import { useEffect, useState } from 'react';
import {
  AssistedError,
  isFinished,
  type AssistedRecord,
  type ImageMetadata,
  type StopCode,
} from '../assisted/model';
import { assistedService, type LocalImage } from '../assisted/service';

const messages = {
  INVALID_REQUEST: 'ตรวจข้อความ ชนิดงาน และไฟล์ที่เลือกอีกครั้ง',
  INVALID_IMAGE:
    'ภาพไม่ถูกต้อง รองรับ JPEG/PNG/WebP ไม่เกิน 10 MiB และ 24 ล้านพิกเซลต่อภาพ',
  LIMIT_EXCEEDED: 'เกินขีดจำกัด: 4 ภาพ/20 MiB ต่องาน, 30 งาน และพื้นที่รวม 100 MiB',
  STALE: 'งานถูกเปลี่ยนจากอีกหน้าต่าง กรุณาอัปเดตสถานะและตรวจงานอีกครั้ง',
  INVALID_STATE: 'สถานะนี้ไม่อนุญาตให้ดำเนินการ กรุณาอัปเดตสถานะ',
  ACTIVE_SESSION: 'มีงานที่อนุมัติแล้วค้างอยู่ ให้ทำงานนั้นให้เสร็จหรือยกเลิกก่อน',
  CONFIRMATION_REQUIRED: 'กรุณาตรวจและยืนยันการดำเนินการ',
  NOT_FOUND: 'ไม่พบงานหรือไฟล์ อาจถูกลบแล้ว กรุณาอัปเดตสถานะ',
  EXPIRED: 'หมดเวลาจัดเตรียม 24 ชั่วโมง กรุณายกเลิกและสร้างงานใหม่',
  STORAGE_UNAVAILABLE: 'อ่านหรือบันทึกงานไม่ได้ ตรวจพื้นที่ว่างแล้วลองใหม่',
};
const statuses: Record<AssistedRecord['status'], string> = {
  awaiting_approval: 'รอตรวจและอนุมัติ',
  ready: 'พร้อมส่งด้วยตนเอง',
  uncertain: 'ต้องยืนยันสถานะการส่ง',
  awaiting_result: 'รอนำเข้าผลลัพธ์',
  blocked: 'หยุดรอผู้ใช้แก้ไข',
  completed: 'นำเข้าผลลัพธ์แล้ว',
  canceled: 'ยกเลิกในเครื่อง',
};
const stops: Record<StopCode, string> = {
  LOGIN_REQUIRED: 'ต้องเข้าสู่ระบบ: เข้าสู่ระบบด้วยตนเอง แล้วตรวจว่าส่งงานไปหรือยัง',
  QUOTA_EXCEEDED: 'ถึงขีดจำกัด: รอให้สิทธิ์ใช้งานกลับมา แล้วตรวจสถานะงานก่อนทำต่อ',
  POLICY_BLOCK: 'บริการไม่อนุญาตคำขอนี้: หยุดงานและตรวจคำขอ ไม่ส่งซ้ำเพื่อเลี่ยงข้อจำกัด',
};
type Run = (
  operation: () => Promise<unknown>,
  notice?: string,
) => Promise<boolean>;
const toImages = (files: FileList | null): LocalImage[] =>
  Array.from(files ?? []).map((file) => ({ name: file.name, bytes: file }));

function LocalPreview({
  sessionId,
  image,
}: {
  sessionId: string;
  image: ImageMetadata;
}) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    void assistedService
      .file(sessionId, image.fileId)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [sessionId, image.fileId]);
  return (
    <figure className="assisted-image">
      {url && <img src={url} alt={image.name} loading="lazy" />}
      <figcaption>
        {image.name} · {image.width}×{image.height} ·{' '}
        {(image.size / 1024).toFixed(0)} KiB
      </figcaption>
      {url && (
        <a href={url} download={image.name}>
          ดาวน์โหลดไฟล์ที่เก็บในเครื่อง
        </a>
      )}
      {error && <p className="error">เปิดไฟล์ไม่ได้ กรุณาอัปเดตสถานะ</p>}
    </figure>
  );
}

function Session({
  record,
  busy,
  run,
}: {
  record: AssistedRecord;
  busy: boolean;
  run: Run;
}) {
  const [reviewed, setReviewed] = useState(false);
  const [notSent, setNotSent] = useState(false);
  const [sent, setSent] = useState(false);
  const [confirmedImport, setConfirmedImport] = useState(false);
  const [confirmedDelete, setConfirmedDelete] = useState(false);
  const [text, setText] = useState('');
  const [image, setImage] = useState<LocalImage>();
  const id = record.sessionId;
  const act = (action: Parameters<typeof assistedService.act>[2]) =>
    void run(() => assistedService.act(id, record.revision, action, true));
  return (
    <article className="queue-job" data-testid="assisted-session">
      <div className="section-heading">
        <strong>
          {id.slice(0, 8)} · {record.operation}
        </strong>
        <span className="tag">
          {statuses[record.status]} · {record.status}
        </span>
      </div>
      <p className="fine-print">
        รหัสงาน {id} · {new Date(record.updatedAt).toLocaleString()}
      </p>
      <details open>
        <summary>ตรวจ prompt และภาพต้นฉบับของงานนี้</summary>
        <pre>{record.prompt}</pre>
        <div className="assisted-images">
          {record.inputs.map((input) => (
            <LocalPreview key={input.fileId} sessionId={id} image={input} />
          ))}
        </div>
      </details>
      {record.status === 'awaiting_approval' && (
        <div>
          <label className="check-label">
            <input
              type="checkbox"
              checked={reviewed}
              disabled={busy}
              onChange={(event) => setReviewed(event.target.checked)}
            />
            ฉันตรวจ prompt และภาพแล้ว และยินยอมส่งข้อมูลเหล่านี้ไปยัง ChatGPT ด้วยตนเอง
          </label>
          <button
            className="primary"
            disabled={busy || !reviewed}
            onClick={() => act('approve')}
          >
            อนุมัติการจัดเตรียมงาน
          </button>
        </div>
      )}
      {record.status === 'ready' && (
        <div>
          <p>
            คัดลอกข้อความจากด้านบนและดาวน์โหลดภาพต้นฉบับที่ต้องใช้
            ขั้นถัดไปจะบันทึกสถานะก่อนให้เปิดเว็บ
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => act('handoff')}
          >
            เริ่มขั้นตอนส่งด้วยตนเอง
          </button>
        </div>
      )}
      {record.status === 'uncertain' && (
        <div>
          <p>
            ระบบยังไม่ทราบว่าส่งงานแล้วหรือไม่ เปิดเว็บ วาง prompt แนบภาพ
            และกดส่งเองเพียงครั้งเดียว จากนั้นยืนยันสถานะด้านล่าง
          </p>
          <a
            className="primary button-link"
            href="https://chatgpt.com/"
            target="_blank"
            rel="noopener noreferrer"
          >
            เปิด ChatGPT เพื่อส่งเอง
          </a>
          <label className="check-label">
            <input
              type="checkbox"
              checked={sent}
              disabled={busy}
              onChange={(event) => setSent(event.target.checked)}
            />
            ฉันกดส่งงานนี้ใน ChatGPT แล้ว
          </label>
          <button disabled={busy || !sent} onClick={() => act('confirm_sent')}>
            ยืนยันส่งแล้วและรอผลลัพธ์
          </button>
        </div>
      )}
      {['ready', 'uncertain', 'awaiting_result'].includes(record.status) && (
        <div className="actions">
          <span>หากพบปัญหาบนเว็บ ให้หยุดงาน:</span>
          {(['LOGIN_REQUIRED', 'QUOTA_EXCEEDED', 'POLICY_BLOCK'] as const).map(
            (code) => (
              <button
                key={code}
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    assistedService.stop(id, record.revision, code),
                  )
                }
              >
                {code === 'LOGIN_REQUIRED'
                  ? 'ต้องเข้าสู่ระบบ'
                  : code === 'QUOTA_EXCEEDED'
                    ? 'ถึงขีดจำกัด'
                    : 'คำขอถูกปฏิเสธ'}
              </button>
            ),
          )}
        </div>
      )}
      {record.stopCode && (
        <p className="error">
          {record.stopCode}: {stops[record.stopCode]}
        </p>
      )}
      {record.status === 'blocked' && (
        <div>
          <p>หากตรวจบทสนทนาแล้วพบว่างานนี้ถูกส่งไปแล้ว ให้กลับไปรอผลลัพธ์เดิม</p>
          <label className="check-label">
            <input
              type="checkbox"
              checked={sent}
              disabled={busy}
              onChange={(event) => setSent(event.target.checked)}
            />
            ฉันตรวจแล้วว่างานนี้ส่งไปแล้ว และจะนำเข้าผลลัพธ์ของงานเดิม
          </label>
          <button disabled={busy || !sent} onClick={() => act('confirm_sent')}>
            ยืนยันส่งแล้วและกลับไปรอผลเดิม
          </button>
        </div>
      )}
      {['uncertain', 'blocked'].includes(record.status) && (
        <div>
          <label className="check-label">
            <input
              type="checkbox"
              checked={notSent}
              disabled={busy}
              onChange={(event) => setNotSent(event.target.checked)}
            />
            ฉันตรวจแล้วว่ายังไม่ได้ส่งงานนี้ และแก้ปัญหาที่แจ้งไว้แล้ว
          </label>
          <button
            disabled={busy || !notSent}
            onClick={() => act('reconcile_not_sent')}
          >
            กลับไปตรวจและอนุมัติใหม่
          </button>
          <p className="fine-print">
            หากส่งไปแล้ว ให้ตรวจผลบนเว็บก่อน ยกเลิกในเครื่องไม่ได้ยกเลิกงานที่ผู้ให้บริการ
          </p>
        </div>
      )}
      {['uncertain', 'awaiting_result'].includes(record.status) && (
        <form
          className="queue-form"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() =>
              assistedService.importResult(
                id,
                record.revision,
                record.operation === 'text' ? { text } : image ? { image } : {},
                confirmedImport,
              ),
            );
          }}
        >
          <h3>นำเข้าผลลัพธ์ที่คุณได้รับ</h3>
          {record.operation === 'text' ? (
            <label>
              ข้อความผลลัพธ์
              <textarea
                data-testid="assisted-result-text"
                required
                maxLength={20000}
                rows={4}
                value={text}
                disabled={busy}
                onChange={(event) => setText(event.target.value)}
              />
            </label>
          ) : (
            <label>
              ภาพผลลัพธ์ที่ดาวน์โหลดจาก ChatGPT
              <input
                data-testid="assisted-result-image"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                required
                disabled={busy}
                onChange={(event) => setImage(toImages(event.target.files)[0])}
              />
            </label>
          )}
          <label className="check-label">
            <input
              data-testid="assisted-confirm-import"
              type="checkbox"
              checked={confirmedImport}
              disabled={busy}
              onChange={(event) => setConfirmedImport(event.target.checked)}
            />
            ฉันตรวจว่าผลลัพธ์ตรงกับรหัสงานนี้ และมีสิทธิ์นำเข้า
          </label>
          <button
            className="primary"
            disabled={
              busy ||
              !confirmedImport ||
              (record.operation === 'text' ? !text.trim() : !image)
            }
            type="submit"
          >
            ยืนยันนำเข้าผลลัพธ์
          </button>
        </form>
      )}
      {record.status === 'completed' && (
        <section>
          <h3>ผลลัพธ์ที่นำเข้า</h3>
          {record.outputText !== null && <pre>{record.outputText}</pre>}
          {record.outputImage && (
            <LocalPreview sessionId={id} image={record.outputImage} />
          )}
        </section>
      )}
      {!isFinished(record) && (
        <button disabled={busy} onClick={() => act('cancel')}>
          ยกเลิกงาน Assisted ในเครื่อง
        </button>
      )}
      <details>
        <summary>เหตุการณ์ของงาน (ไม่มี prompt หรือภาพใน audit)</summary>
        {record.audit.map((event, index) => (
          <p key={index}>
            {event.timestamp} · {event.action}
          </p>
        ))}
      </details>
      <label className="check-label">
        <input
          type="checkbox"
          checked={confirmedDelete}
          disabled={busy}
          onChange={(event) => setConfirmedDelete(event.target.checked)}
        />
        ยืนยันลบงานนี้พร้อม prompt ภาพ และผลลัพธ์ในเครื่อง
      </label>
      <button
        disabled={busy || !confirmedDelete}
        onClick={() =>
          void run(() =>
            assistedService.delete(id, record.revision, confirmedDelete),
          )
        }
      >
        ลบงาน Assisted นี้
      </button>
    </article>
  );
}

export function AssistedPanel() {
  const [sessions, setSessions] = useState<AssistedRecord[]>([]);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [prompt, setPrompt] = useState('');
  const [operation, setOperation] = useState<'text' | 'image_edit'>('text');
  const [files, setFiles] = useState<LocalImage[]>([]);
  const [fileKey, setFileKey] = useState(0);
  const record =
    sessions.find((session) => session.sessionId === selected) ?? sessions[0];
  useEffect(() => {
    let active = true;
    void assistedService
      .list()
      .then((records) => {
        if (active) setSessions(records);
      })
      .catch(() => {
        if (active) setError(messages.STORAGE_UNAVAILABLE);
      });
    return () => {
      active = false;
    };
  }, []);
  const run: Run = async (action, success = 'บันทึกสถานะในเครื่องแล้ว') => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setSessions(await assistedService.list());
      setNotice(success);
      return true;
    } catch (cause) {
      setError(
        cause instanceof AssistedError
          ? messages[cause.code]
          : messages.STORAGE_UNAVAILABLE,
      );
      try {
        setSessions(await assistedService.list());
      } catch {
        /* Preserve redacted error. */
      }
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      id="assisted-workspace"
      className="panel queue-panel"
      aria-label="Assisted ChatGPT workspace"
    >
      <div className="section-heading">
        <div>
          <p className="eyebrow">ASSISTED CHATGPT · PHASE 3 PREVIEW</p>
          <h2>จัดเตรียมงาน ChatGPT และนำเข้าผลลัพธ์</h2>
        </div>
        <span className="tag">ส่งเอง · นำเข้าเอง</span>
      </div>
      <p className="fine-print">
        ภาพและ prompt เก็บในเครื่องจนกว่าคุณจะส่งเองบนเว็บ ระบบไม่อ่านหน้า ChatGPT
        ไม่กดส่งและไม่ดึงผลลัพธ์ให้อัตโนมัติ ภาพต้นฉบับเก็บแยกจากภาพผลลัพธ์
        และไม่รับประกันใบหน้าเหมือนเดิม 100%
      </p>
      <p className="fine-print">
        อนุมัติได้ทีละงาน · 4 ภาพ/20 MiB ต่องาน · พื้นที่รวม 100 MiB · ลบงานที่จบเกิน 7
        วันเมื่อเปิดหรืออัปเดตหน้านี้ งานค้างต้องลบเอง
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <form
        className="queue-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const id = await assistedService.create(
              { operation, prompt },
              files,
            );
            setSelected(id);
          }, 'สร้างงานแล้ว กรุณาตรวจ prompt และภาพก่อนอนุมัติ').then((ok) => {
            if (ok) {
              setPrompt('');
              setFiles([]);
              setFileKey((value) => value + 1);
            }
          });
        }}
      >
        <label>
          ประเภทงาน
          <select
            data-testid="assisted-operation"
            value={operation}
            disabled={busy}
            onChange={(event) =>
              setOperation(event.target.value as typeof operation)
            }
          >
            <option value="text">ข้อความ</option>
            <option value="image_edit">แก้ไขภาพ</option>
          </select>
        </label>
        <label>
          Prompt สำหรับ ChatGPT
          <textarea
            data-testid="assisted-prompt"
            required
            maxLength={16000}
            rows={4}
            value={prompt}
            disabled={busy}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </label>
        <label>
          ภาพต้นฉบับ (เลือกจากเครื่อง)
          <input
            key={fileKey}
            data-testid="assisted-input-images"
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onChange={(event) => setFiles(toImages(event.target.files))}
          />
        </label>
        <p className="fine-print">
          {files.length} ภาพ ·{' '}
          {(
            files.reduce((sum, file) => sum + file.bytes.size, 0) / 1024
          ).toFixed(0)}{' '}
          KiB
        </p>
        <div className="actions">
          <button
            className="primary"
            type="submit"
            disabled={
              busy ||
              !prompt.trim() ||
              (operation === 'image_edit' && !files.length)
            }
          >
            จัดเตรียมงาน Assisted
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(async () => {}, 'อัปเดตสถานะแล้ว')}
          >
            อัปเดตงาน Assisted
          </button>
        </div>
      </form>
      {!!sessions.length && (
        <label>
          เลือกงาน Assisted ({sessions.length}/30)
          <select
            aria-label="เลือกงาน Assisted"
            value={record?.sessionId ?? ''}
            disabled={busy}
            onChange={(event) => setSelected(event.target.value)}
          >
            {sessions.map((session) => (
              <option key={session.sessionId} value={session.sessionId}>
                {session.sessionId.slice(0, 8)} · {statuses[session.status]}
              </option>
            ))}
          </select>
        </label>
      )}
      {record && (
        <Session
          key={`${record.sessionId}:${record.revision}`}
          record={record}
          busy={busy}
          run={run}
        />
      )}
    </section>
  );
}
