import { useState } from 'react';
import type { Request } from '../core/messages';
import type { JobRecord, QueueSnapshot } from '../queue/model';

interface Props {
  queue: QueueSnapshot;
  busy: boolean;
  send(input: Request): Promise<boolean>;
}
const labels: Record<JobRecord['status'], string> = {
  queued: 'รอประมวลผล',
  awaiting_approval: 'รออนุมัติ',
  running: 'กำลังทำงาน',
  awaiting_result: 'รอผลลัพธ์',
  validating: 'ตรวจผลลัพธ์',
  completed: 'สำเร็จ',
  paused: 'พักงาน',
  failed: 'ผิดพลาด',
  canceled: 'ยกเลิก',
  uncertain: 'ต้องตรวจสอบก่อนเริ่มใหม่',
};
export function QueuePanel({ queue, busy, send }: Props) {
  const [prompt, setPrompt] = useState('');
  const [key, setKey] = useState<string>(() => crypto.randomUUID());
  const [approval, setApproval] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRetry, setConfirmRetry] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(0);
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(queue.jobs.length / 20) - 1),
  );
  const action = (
    jobId: string,
    next: 'approve' | 'pause' | 'resume' | 'cancel' | 'retry',
  ) => {
    void send({
      schemaVersion: '1.0',
      type: 'queue.action',
      jobId,
      action: next,
    });
  };
  return (
    <section id="local-queue" className="panel queue-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">LOCAL MOCK QUEUE</p>
          <h2>งานจำลองในเครื่อง</h2>
        </div>
        <span className="tag">
          {queue.paused ? 'Paused' : 'Ready'} · {queue.total}/200
        </span>
      </div>
      <p className="fine-print">
        ใช้ข้อความตัวอย่างเพื่อทดสอบคิวเท่านั้น งานนี้ไม่ส่งไปยัง ChatGPT หรือบริการภายนอก
        เก็บประวัติที่จบแล้วไม่เกิน 7 วัน
      </p>
      <form
        className="queue-form"
        onSubmit={(event) => {
          event.preventDefault();
          void send({
            schemaVersion: '1.0',
            type: 'queue.add',
            prompt,
            idempotencyKey: key,
            approvalRequired: approval,
          }).then((ok) => {
            if (ok) {
              setPrompt('');
              setKey(crypto.randomUUID());
              setPage(0);
            }
          });
        }}
      >
        <label>
          ข้อความตัวอย่าง
          <textarea
            required
            maxLength={16000}
            rows={3}
            value={prompt}
            disabled={busy}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="เช่น ทดสอบการประมวลผลงานจำลอง"
          />
        </label>
        <label>
          รหัสป้องกันงานซ้ำ
          <input
            required
            maxLength={128}
            value={key}
            disabled={busy}
            onChange={(event) => setKey(event.target.value)}
          />
        </label>
        <label className="check-label">
          <input
            type="checkbox"
            checked={approval}
            disabled={busy}
            onChange={(event) => setApproval(event.target.checked)}
          />
          ตรวจและอนุมัติก่อนเริ่มงานจำลอง
        </label>
        <div className="actions">
          <button
            className="primary"
            disabled={busy || !prompt.trim()}
            type="submit"
          >
            เพิ่มงานจำลอง
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void send({
                schemaVersion: '1.0',
                type: 'queue.pause',
                paused: !queue.paused,
              });
            }}
          >
            {queue.paused ? 'เดินคิวต่อ' : 'พักคิวทั้งหมด'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              void send({ schemaVersion: '1.0', type: 'gateway.snapshot' });
            }}
          >
            อัปเดตสถานะ
          </button>
        </div>
      </form>
      <p className="fine-print">
        พักคิวจะหยุดเริ่มงานใหม่ งานที่เริ่มแล้วอาจเสร็จได้
        การยกเลิกเป็นการยกเลิกในเครื่องและไม่ได้รับประกันการยกเลิกที่ผู้ให้บริการ
      </p>
      {!queue.jobs.length && <p className="empty-state">ยังไม่มีงานจำลอง</p>}
      {queue.jobs
        .slice(currentPage * 20, currentPage * 20 + 20)
        .map((record) => {
          const id = record.job.jobId;
          const terminal =
            ['completed', 'canceled'].includes(record.status) ||
            (record.status === 'failed' && !record.retryable);
          return (
            <article className="queue-job" aria-label={`งาน ${id}`} key={id}>
              <div className="section-heading">
                <strong>{id.slice(0, 8)}</strong>
                <span className="tag">
                  {labels[record.status]} · {record.status}
                </span>
              </div>
              <p className="fine-print">
                ครั้งที่ {record.attempts}/3 ·{' '}
                {new Date(record.updatedAt).toLocaleString()} · รหัส{' '}
                {record.job.idempotencyKey}
              </p>
              <details open={record.status === 'awaiting_approval'}>
                <summary>ตรวจข้อความและผลลัพธ์</summary>
                <pre>{record.job.prompt}</pre>
                {record.status === 'completed' &&
                  record.outputText !== null && (
                    <>
                      <strong>ผลลัพธ์จำลอง</strong>
                      <pre>{record.outputText}</pre>
                    </>
                  )}
              </details>
              {record.errorCode && (
                <p className="error">
                  {record.errorCode}
                  {record.retryable && record.nextAttemptAt !== null
                    ? ` · จะลองใหม่หลัง ${new Date(record.nextAttemptAt).toLocaleString()} เมื่อคิวทำงาน`
                    : ''}
                </p>
              )}
              <div className="actions">
                {record.status === 'awaiting_approval' && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => action(id, 'approve')}
                  >
                    อนุมัติงานจำลอง
                  </button>
                )}
                {(['queued', 'awaiting_approval'].includes(record.status) ||
                  (record.status === 'failed' && record.retryable)) && (
                  <button disabled={busy} onClick={() => action(id, 'pause')}>
                    พักงาน
                  </button>
                )}
                {record.status === 'paused' && (
                  <button disabled={busy} onClick={() => action(id, 'resume')}>
                    ทำงานต่อ
                  </button>
                )}
                {record.status === 'failed' && record.retryable && (
                  <button disabled={busy} onClick={() => action(id, 'retry')}>
                    ขอลองใหม่ตอนนี้
                  </button>
                )}
                {!terminal && (
                  <button disabled={busy} onClick={() => action(id, 'cancel')}>
                    ยกเลิกงาน
                  </button>
                )}
              </div>
              {record.status === 'uncertain' && (
                <div>
                  <p>งานถูกหยุดระหว่างทำงาน จึงยังยืนยันผลไม่ได้ ระบบจะไม่ส่งซ้ำเอง</p>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={confirmRetry[id] ?? false}
                      disabled={busy}
                      onChange={(event) =>
                        setConfirmRetry({
                          ...confirmRetry,
                          [id]: event.target.checked,
                        })
                      }
                    />
                    ฉันตรวจสอบแล้วและยืนยันให้ขออนุมัติเริ่มงานจำลองใหม่
                  </label>
                  <button
                    disabled={busy || !confirmRetry[id] || record.attempts >= 3}
                    onClick={() => {
                      void send({
                        schemaVersion: '1.0',
                        type: 'queue.reconcile',
                        jobId: id,
                        confirmResubmit: true,
                      });
                    }}
                  >
                    ยืนยันตรวจสอบและขอเริ่มใหม่
                  </button>
                </div>
              )}
            </article>
          );
        })}
      {queue.jobs.length > 20 && (
        <div className="actions">
          <button
            disabled={!currentPage || busy}
            onClick={() => setPage(currentPage - 1)}
          >
            ก่อนหน้า
          </button>
          <span>
            หน้า {currentPage + 1}/{Math.ceil(queue.jobs.length / 20)}
          </span>
          <button
            disabled={(currentPage + 1) * 20 >= queue.jobs.length || busy}
            onClick={() => setPage(currentPage + 1)}
          >
            ถัดไป
          </button>
        </div>
      )}
      <details className="audit-list">
        <summary>เหตุการณ์ล่าสุด ({queue.events.length})</summary>
        {queue.events.map((event) => (
          <p key={event.eventId}>
            {event.order} · {event.timestamp} · {event.jobId.slice(0, 8)} ·{' '}
            {event.status}
          </p>
        ))}
      </details>
      <div className="retention-controls">
        <label className="check-label">
          <input
            type="checkbox"
            checked={confirmDelete}
            disabled={busy}
            onChange={(event) => setConfirmDelete(event.target.checked)}
          />
          ยืนยันลบงานที่จบแล้วพร้อมข้อความ ผลลัพธ์ และเหตุการณ์
        </label>
        <p className="fine-print">
          การลบจะล้างข้อมูลตรวจงานซ้ำของงานเหล่านั้นด้วย งานที่ยังค้างจะคงอยู่
        </p>
        <button
          disabled={busy || !confirmDelete}
          onClick={() => {
            void send({
              schemaVersion: '1.0',
              type: 'queue.clear_finished',
              confirmDelete: true,
            }).then((ok) => {
              if (ok) setConfirmDelete(false);
            });
          }}
        >
          ล้างประวัติที่จบแล้ว
        </button>
      </div>
    </section>
  );
}
