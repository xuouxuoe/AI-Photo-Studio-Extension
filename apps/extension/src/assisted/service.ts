import { z } from 'zod';
import { LIMITS } from '@gateway/contracts';
import {
  AssistedError,
  AssistedRecordSchema,
  ImageMetadataSchema,
  StopCodeSchema,
  ASSISTED_LIMITS,
  isFinished,
  type AssistedRecord,
  type AssistedRepository,
  type StoredAssisted,
  type StopCode,
} from './model';
import { IndexedDbAssisted } from './storage';
import { inspectImageHeader } from './image-header';

export interface LocalImage {
  name: string;
  bytes: Blob;
}
type Action =
  'approve' | 'handoff' | 'confirm_sent' | 'reconcile_not_sent' | 'cancel';
type Dimensions = (bytes: Blob) => Promise<{ width: number; height: number }>;
const decodeDimensions: Dimensions = async (bytes) => {
  const bitmap = await createImageBitmap(bytes);
  try {
    return { width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
};
const CreateSchema = z
  .object({
    operation: z.enum(['text', 'image_edit']),
    prompt: z.string().trim().min(1).max(LIMITS.promptChars),
  })
  .strict();
export class AssistedService {
  constructor(
    private readonly repository: AssistedRepository,
    private readonly now = Date.now,
    private readonly uuid = () => crypto.randomUUID() as string,
    private readonly dimensions: Dimensions = decodeDimensions,
  ) {}
  private async image(input: LocalImage) {
    try {
      if (
        !(input.bytes instanceof Blob) ||
        !input.bytes.size ||
        input.bytes.size > LIMITS.attachmentBytes
      )
        throw new AssistedError('LIMIT_EXCEEDED');
      // Check the byte signature before attempting to decode untrusted image data.
      const bytes = new Uint8Array(await input.bytes.arrayBuffer());
      const png = [137, 80, 78, 71, 13, 10, 26, 10].every(
        (value, index) => bytes[index] === value,
      );
      const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
      const webp =
        String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
        String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
      const mimeType = png
        ? 'image/png'
        : jpeg
          ? 'image/jpeg'
          : webp
            ? 'image/webp'
            : null;
      if (!mimeType || mimeType !== input.bytes.type)
        throw new AssistedError('INVALID_IMAGE');
      const header = inspectImageHeader(bytes, mimeType);
      const dimensions = await this.dimensions(input.bytes);
      // Native decoders may apply EXIF orientation and exchange width/height.
      if (!(
        (header.width === dimensions.width &&
          header.height === dimensions.height) ||
        (header.width === dimensions.height &&
          header.height === dimensions.width)
      ))
        throw new AssistedError('INVALID_IMAGE');
      const checksum = [
        ...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      ]
        .map((value) => value.toString(16).padStart(2, '0'))
        .join('');
      const metadata = ImageMetadataSchema.safeParse({
        fileId: this.uuid(),
        name: input.name,
        mimeType,
        size: bytes.byteLength,
        checksum,
        ...dimensions,
      });
      if (!metadata.success) throw new AssistedError('INVALID_IMAGE');
      return {
        metadata: metadata.data,
        file: { fileId: metadata.data.fileId, bytes: input.bytes },
      };
    } catch (error) {
      if (error instanceof AssistedError) throw error;
      throw new AssistedError('INVALID_IMAGE');
    }
  }
  private clean(sessions: StoredAssisted[]) {
    for (let index = sessions.length - 1; index >= 0; index--) {
      const record = sessions[index]!.record;
      if (
        isFinished(record) &&
        Date.parse(record.updatedAt) < this.now() - ASSISTED_LIMITS.retentionMs
      )
        sessions.splice(index, 1);
    }
  }
  private find(sessions: StoredAssisted[], id: string, revision: number) {
    const session = sessions.find(({ record }) => record.sessionId === id);
    if (!session) throw new AssistedError('NOT_FOUND');
    if (session.record.revision !== revision) throw new AssistedError('STALE');
    return session;
  }
  private audit(
    record: AssistedRecord,
    action: AssistedRecord['audit'][number]['action'],
  ) {
    record.updatedAt = new Date(this.now()).toISOString();
    record.revision++;
    record.audit = [
      ...record.audit,
      { timestamp: record.updatedAt, action },
    ].slice(-50);
    AssistedRecordSchema.parse(record);
  }
  async create(input: unknown, files: readonly LocalImage[]) {
    const parsed = CreateSchema.safeParse(input);
    if (!parsed.success) throw new AssistedError('INVALID_REQUEST');
    if (
      files.length > LIMITS.attachments ||
      files.reduce((sum, file) => sum + file.bytes.size, 0) > LIMITS.totalBytes
    )
      throw new AssistedError('LIMIT_EXCEEDED');
    if (parsed.data.operation === 'image_edit' && !files.length)
      throw new AssistedError('INVALID_REQUEST');
    const images: {
      metadata: ReturnType<typeof ImageMetadataSchema.parse>;
      file: StoredAssisted['files'][number];
    }[] = [];
    // Sequential validation bounds peak encoded/decoded memory to one image at a time.
    for (const file of files) images.push(await this.image(file));
    const timestamp = new Date(this.now()).toISOString();
    const record: AssistedRecord = AssistedRecordSchema.parse({
      schemaVersion: '1.0',
      sessionId: this.uuid(),
      revision: 0,
      provider: 'chatgpt-web',
      ...parsed.data,
      inputs: images.map((image) => image.metadata),
      outputText: null,
      outputImage: null,
      status: 'awaiting_approval',
      stopCode: null,
      createdAt: timestamp,
      updatedAt: timestamp,
      expiresAt: new Date(this.now() + 86400000).toISOString(),
      approvedAt: null,
      audit: [{ timestamp, action: 'created' }],
    });
    return this.repository.mutate((sessions) => {
      this.clean(sessions);
      if (
        sessions.length >= ASSISTED_LIMITS.sessions ||
        sessions.reduce(
          (sum, session) =>
            sum +
            session.files.reduce((count, file) => count + file.bytes.size, 0),
          0,
        ) +
          files.reduce((sum, file) => sum + file.bytes.size, 0) >
          ASSISTED_LIMITS.storedBytes
      )
        throw new AssistedError('LIMIT_EXCEEDED');
      if (
        sessions.some(
          (session) => session.record.sessionId === record.sessionId,
        )
      )
        throw new AssistedError('INVALID_REQUEST');
      sessions.push({ record, files: images.map((image) => image.file) });
      return record.sessionId;
    });
  }
  async list() {
    return this.repository.mutate((sessions) => {
      this.clean(sessions);
      return sessions
        .map(({ record }) => structuredClone(record))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }
  async file(id: string, fileId: string) {
    return this.repository.mutate((sessions) => {
      const session = sessions.find(({ record }) => record.sessionId === id);
      const file = session?.files.find((entry) => entry.fileId === fileId);
      if (!file) throw new AssistedError('NOT_FOUND');
      return file.bytes;
    });
  }
  async act(id: string, revision: number, action: Action, confirmed: boolean) {
    if (confirmed !== true) throw new AssistedError('CONFIRMATION_REQUIRED');
    return this.repository.mutate((sessions) => {
      const { record } = this.find(sessions, id, revision);
      if (isFinished(record)) throw new AssistedError('INVALID_STATE');
      if (action === 'approve') {
        if (record.status !== 'awaiting_approval')
          throw new AssistedError('INVALID_STATE');
        if (Date.parse(record.expiresAt) <= this.now())
          throw new AssistedError('EXPIRED');
        if (
          sessions.some(
            ({ record: other }) =>
              other.sessionId !== id && other.approvedAt && !isFinished(other),
          )
        )
          throw new AssistedError('ACTIVE_SESSION');
        record.approvedAt = new Date(this.now()).toISOString();
        record.status = 'ready';
        this.audit(record, 'approved');
      } else if (action === 'handoff') {
        if (record.status !== 'ready') throw new AssistedError('INVALID_STATE');
        if (Date.parse(record.expiresAt) <= this.now())
          throw new AssistedError('EXPIRED');
        // Durable uncertainty BEFORE the UI offers a link to the provider. Never auto-resend.
        record.status = 'uncertain';
        this.audit(record, 'handoff');
      } else if (action === 'confirm_sent') {
        if (!['uncertain', 'blocked'].includes(record.status))
          throw new AssistedError('INVALID_STATE');
        // User reconciles an already-submitted job. This never authorizes another send.
        record.stopCode = null;
        record.status = 'awaiting_result';
        this.audit(record, 'sent_confirmed');
      } else if (action === 'reconcile_not_sent') {
        if (!['uncertain', 'blocked'].includes(record.status))
          throw new AssistedError('INVALID_STATE');
        if (Date.parse(record.expiresAt) <= this.now())
          throw new AssistedError('EXPIRED');
        record.status = 'awaiting_approval';
        record.approvedAt = null;
        record.stopCode = null;
        this.audit(record, 'reconciled');
      } else if (action === 'cancel') {
        record.status = 'canceled';
        record.stopCode = null;
        this.audit(record, 'canceled');
      } else throw new AssistedError('INVALID_REQUEST');
    });
  }
  async stop(id: string, revision: number, code: StopCode) {
    const parsed = StopCodeSchema.safeParse(code);
    if (!parsed.success) throw new AssistedError('INVALID_REQUEST');
    return this.repository.mutate((sessions) => {
      const { record } = this.find(sessions, id, revision);
      if (!['ready', 'uncertain', 'awaiting_result'].includes(record.status))
        throw new AssistedError('INVALID_STATE');
      record.status = 'blocked';
      record.stopCode = parsed.data;
      this.audit(record, 'stopped');
    });
  }
  async importResult(
    id: string,
    revision: number,
    input: { text?: string; image?: LocalImage },
    confirmed: boolean,
  ) {
    if (confirmed !== true) throw new AssistedError('CONFIRMATION_REQUIRED');
    const parsed = z
      .object({
        text: z.string().trim().min(1).max(20000).optional(),
        image: z
          .object({ name: z.string(), bytes: z.instanceof(Blob) })
          .strict()
          .optional(),
      })
      .strict()
      .safeParse(input);
    if (!parsed.success || !!parsed.data.text === !!parsed.data.image)
      throw new AssistedError('INVALID_REQUEST');
    const image = parsed.data.image
      ? await this.image(parsed.data.image)
      : null;
    return this.repository.mutate((sessions) => {
      const session = this.find(sessions, id, revision);
      const { record } = session;
      if (!['uncertain', 'awaiting_result'].includes(record.status))
        throw new AssistedError('INVALID_STATE');
      if (record.operation === 'image_edit' ? !image : !parsed.data.text)
        throw new AssistedError('INVALID_REQUEST');
      if (image) {
        if (
          sessions.reduce(
            (sum, item) =>
              sum +
              item.files.reduce((count, file) => count + file.bytes.size, 0),
            0,
          ) +
            image.file.bytes.size >
          ASSISTED_LIMITS.storedBytes
        )
          throw new AssistedError('LIMIT_EXCEEDED');
        session.files.push(image.file);
        record.outputImage = image.metadata;
      } else record.outputText = parsed.data.text!;
      record.status = 'completed';
      this.audit(record, 'imported');
    });
  }
  async delete(id: string, revision: number, confirmed: boolean) {
    if (confirmed !== true) throw new AssistedError('CONFIRMATION_REQUIRED');
    return this.repository.mutate((sessions) => {
      const session = this.find(sessions, id, revision);
      sessions.splice(sessions.indexOf(session), 1);
    });
  }
}
export const assistedService = new AssistedService(new IndexedDbAssisted());
