import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ResponseSchema, type Request, type Snapshot } from '../core/messages';
import './styles.css';
import { QueuePanel } from './QueuePanel';
import { AssistedPanel } from './AssistedPanel';

const page = location.pathname.endsWith('popup.html')
  ? 'popup'
  : location.pathname.endsWith('options.html')
    ? 'settings'
    : 'dashboard';
const errors = {
  UNAUTHORIZED: 'เปิดหน้าผ่านส่วนขยาย AI Browser Gateway แล้วลองใหม่',
  INVALID_REQUEST: 'ข้อมูลไม่ตรงกับเวอร์ชันส่วนขยาย กรุณาโหลดส่วนขยายใหม่',
  STORAGE_UNAVAILABLE:
    'อ่านหรือบันทึกข้อมูลไม่ได้ ตรวจสอบพื้นที่จัดเก็บหรือโหลดส่วนขยายใหม่แล้วลองอีกครั้ง',
  DUPLICATE_JOB: 'รหัสงานซ้ำ กรุณาใช้รหัสป้องกันงานซ้ำใหม่',
  INVALID_STATE: 'สถานะงานเปลี่ยนแล้ว กรุณาอัปเดตสถานะและลองอีกครั้ง',
  NOT_FOUND: 'ไม่พบงาน อาจถูกลบตามระยะเก็บข้อมูล กรุณาอัปเดตสถานะ',
  RETRY_NOT_ALLOWED: 'งานนี้ยังลองใหม่ไม่ได้ หรือครบจำนวนครั้งแล้ว กรุณาตรวจสอบสถานะ',
  APPROVAL_REQUIRED: 'กรุณาตรวจข้อความและอนุมัติงานก่อนเริ่ม',
  QUEUE_FULL: 'พื้นที่คิวครบ 200 งาน กรุณาล้างประวัติที่จบแล้วก่อนเพิ่มงาน',
  EXPIRED: 'งานหมดอายุแล้ว กรุณาสร้างงานใหม่',
  UNSUPPORTED_OPERATION: 'เวอร์ชันนี้รองรับเฉพาะงานข้อความจำลองในเครื่อง',
};

async function request(input: Request): Promise<Snapshot> {
  const response = ResponseSchema.parse(
    await chrome.runtime.sendMessage(input),
  );
  if (!response.ok) throw new Error(errors[response.errorCode]);
  return response.snapshot;
}

function App() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [compact, setCompact] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function perform(input: Request): Promise<boolean> {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setSnapshot(await request(input));
      setNotice(
        input.type === 'gateway.snapshot'
          ? 'อัปเดตสถานะแล้ว'
          : 'ดำเนินการเรียบร้อยแล้ว',
      );
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error && Object.values(errors).includes(cause.message)
          ? cause.message
          : 'ดำเนินการไม่ได้ กรุณาโหลดส่วนขยายใหม่แล้วลองอีกครั้ง',
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function load() {
    setBusy(true);
    setError('');
    try {
      const next = await request({
        schemaVersion: '1.0',
        type: 'gateway.snapshot',
      });
      setSnapshot(next);
      setCompact(next.settings.compactView);
    } catch {
      setError('เชื่อมต่อส่วนขยายไม่ได้ กรุณาโหลดส่วนขยายใหม่แล้วลองอีกครั้ง');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    request({ schemaVersion: '1.0', type: 'gateway.snapshot' })
      .then((next) => {
        if (active) {
          setSnapshot(next);
          setCompact(next.settings.compactView);
        }
      })
      .catch(() => {
        if (active) setError('เชื่อมต่อส่วนขยายไม่ได้ กรุณาโหลดส่วนขยายใหม่แล้วลองอีกครั้ง');
      });
    return () => {
      active = false;
    };
  }, []);

  async function update(reset: boolean) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = await request(
        reset
          ? { schemaVersion: '1.0', type: 'settings.reset' }
          : {
              schemaVersion: '1.0',
              type: 'settings.save',
              settings: { schemaVersion: '1.0', compactView: compact },
            },
      );
      setSnapshot(next);
      setCompact(next.settings.compactView);
      setNotice(reset ? 'คืนค่าการตั้งค่าแล้ว' : 'บันทึกการตั้งค่าแล้ว');
    } catch (cause) {
      setError(
        cause instanceof Error && Object.values(errors).includes(cause.message)
          ? cause.message
          : 'บันทึกไม่ได้ กรุณาโหลดส่วนขยายใหม่แล้วลองอีกครั้ง',
      );
    } finally {
      setBusy(false);
    }
  }

  const popup = page === 'popup';
  return (
    <div className={popup ? 'popup-shell' : 'app-shell'}>
      {!popup && (
        <aside className="sidebar">
          <a className="brand" href="dashboard.html">
            <span className="brand-mark">G</span>
            <span>
              Browser Gateway<small>AI PHOTO STUDIO v4</small>
            </span>
          </a>
          <p className="nav-label">WORKSPACE</p>
          <nav aria-label="Main navigation">
            <a
              aria-current={page === 'dashboard' ? 'page' : undefined}
              href="dashboard.html"
            >
              ภาพรวม <span>↗</span>
            </a>
            <a
              aria-current={page === 'settings' ? 'page' : undefined}
              href="options.html"
            >
              การตั้งค่า <span>⚙</span>
            </a>
          </nav>
          <div className="sidebar-bottom">
            <span className="status-dot" /> Standalone mode
            <p>ข้อมูลการตั้งค่าอยู่ในเบราว์เซอร์นี้</p>
            <small>Gateway foundation · v0.1.0</small>
          </div>
        </aside>
      )}
      <main
        className={
          snapshot?.settings.compactView ? 'content compact' : 'content'
        }
      >
        <header className="topbar">
          <span>
            {popup
              ? 'AI BROWSER GATEWAY'
              : 'Workspace / ' +
                (page === 'settings' ? 'Settings' : 'Overview')}
          </span>
          <span className="pill">
            <span className="status-dot" />
            {snapshot ? 'Standalone' : 'Connecting'}
          </span>
        </header>
        <section className="intro">
          <p className="eyebrow">YOUR BROWSER. YOUR CONTROL.</p>
          <h1>
            {popup
              ? 'Browser Gateway'
              : page === 'settings'
                ? 'การตั้งค่า'
                : 'พื้นที่ทำงานของคุณ'}
          </h1>
          <p>
            {page === 'settings'
              ? 'ปรับการแสดงผลและจัดการข้อมูลการตั้งค่าในเครื่อง'
              : 'จุดเชื่อมต่อ AI ที่ออกแบบให้คุณตรวจสอบและควบคุมทุกขั้นตอน'}
          </p>
        </section>
        {error && (
          <div role="alert" className="error">
            {error}{' '}
            <button
              disabled={busy}
              onClick={() => {
                void load();
              }}
            >
              ลองอีกครั้ง
            </button>
          </div>
        )}
        {notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
        {!snapshot && !error && <p role="status">กำลังเชื่อมต่อส่วนขยาย…</p>}
        {page === 'settings' ? (
          <section className="panel settings-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">PREFERENCES</p>
                <h2>การแสดงผล</h2>
              </div>
              <span className="tag">Local only</span>
            </div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void update(false);
              }}
            >
              <label className="setting-row">
                <span>
                  <strong>มุมมองกระชับ</strong>
                  <small>ลดช่องว่างในการแสดงผลของ Dashboard</small>
                </span>
                <input
                  type="checkbox"
                  checked={compact}
                  disabled={!snapshot || busy}
                  onChange={(event) => setCompact(event.target.checked)}
                />
              </label>
              <div className="actions">
                <button
                  className="primary"
                  disabled={!snapshot || busy}
                  type="submit"
                >
                  {busy ? 'กำลังบันทึก…' : 'บันทึกการตั้งค่า'}
                </button>
                <button
                  disabled={!snapshot || busy}
                  type="button"
                  onClick={() => {
                    void update(true);
                  }}
                >
                  คืนค่าการตั้งค่า
                </button>
              </div>
            </form>
            <p className="fine-print">
              เวอร์ชันนี้จัดเก็บเฉพาะการตั้งค่าการแสดงผล ไม่มี prompt รูปภาพ token
              หรือประวัติงาน การคืนค่าจะลบเฉพาะการตั้งค่านี้
            </p>
          </section>
        ) : (
          <>
            <section className="hero">
              <div>
                <span className="hero-label">GATEWAY FOUNDATION</span>
                <h2>พร้อมสำหรับก้าวแรก</h2>
                <p>
                  โครงสร้างพื้นฐานทำงานในเบราว์เซอร์ของคุณ
                  <br />
                  สร้างงานข้อความจำลอง ตรวจข้อความ และอนุมัติก่อนเริ่มงานในเครื่อง
                </p>
                {popup ? (
                  <a
                    className="primary button-link"
                    href="dashboard.html"
                    target="_blank"
                    rel="noreferrer"
                  >
                    เปิด Dashboard ↗
                  </a>
                ) : (
                  <button
                    className="primary"
                    type="button"
                    onClick={() =>
                      document
                        .getElementById('local-queue')
                        ?.scrollIntoView({ behavior: 'smooth' })
                    }
                  >
                    สร้างงานจำลอง ↓
                  </button>
                )}
              </div>
              <div className="gateway-visual" aria-hidden="true">
                <div className="gateway-orbit">
                  <div className="gateway-core">
                    G<span>GATEWAY</span>
                  </div>
                </div>
                <span className="orbit-label">LOCAL · INDEPENDENT</span>
              </div>
            </section>
            {!popup && (
              <section
                className="grid grid-cols-1 gap-4 md:grid-cols-3"
                aria-label="Gateway status"
              >
                <article className="metric">
                  <p>การเชื่อมต่อ</p>
                  <strong>Standalone</strong>
                  <small>ทำงานในเบราว์เซอร์นี้</small>
                </article>
                <article className="metric">
                  <p>ระบบคิว</p>
                  <strong>
                    {snapshot
                      ? snapshot.queue.paused
                        ? 'พักคิว'
                        : 'พร้อมรับงาน'
                      : '—'}
                  </strong>
                  <small>
                    {snapshot
                      ? `${snapshot.queue.total} งานในประวัติ`
                      : 'กำลังอ่านสถานะ'}
                  </small>
                </article>
                <article className="metric">
                  <p>Provider ที่ประมวลผลได้</p>
                  <strong>
                    {snapshot
                      ? snapshot.capabilities.providers.filter(
                          (provider) => provider.enabled,
                        ).length
                      : '—'}
                  </strong>
                  <small>รอการตรวจสอบตามแต่ละ Phase</small>
                </article>
              </section>
            )}
            <section className="panel">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">PROVIDER ADAPTERS</p>
                  <h2>การเชื่อมต่อ AI</h2>
                </div>
                <span className="tag">
                  {snapshot
                    ? `${snapshot.capabilities.providers.filter((provider) => provider.enabled).length} enabled`
                    : 'Loading'}
                </span>
              </div>
              {snapshot?.capabilities.providers.map((provider) => (
                <div className="provider-row" key={provider.provider}>
                  <span className="provider-icon">
                    {provider.provider === 'mock'
                      ? 'M'
                      : provider.provider === 'chatgpt-web'
                        ? 'C'
                        : 'A'}
                  </span>
                  <div>
                    <strong>
                      {provider.provider === 'mock'
                        ? 'Mock provider'
                        : provider.provider === 'chatgpt-web'
                          ? 'ChatGPT Web'
                          : 'Official API'}
                    </strong>
                    <small>
                      {provider.provider === 'mock'
                        ? 'ข้อความจำลองในเครื่อง · คิวและการอนุมัติ'
                        : provider.provider === 'chatgpt-web'
                          ? 'ผู้ใช้ตรวจสอบ ส่งเอง และนำเข้าผลลัพธ์ · Phase 3'
                          : 'ผ่าน server adapter ที่ได้รับอนุญาต · ระยะถัดไป'}
                    </small>
                  </div>
                  <span className="tag">
                    {provider.enabled ? 'Local mock' : 'Disabled'}
                  </span>
                </div>
              ))}
            </section>
            {!popup && snapshot && <AssistedPanel />}
            {!popup && snapshot && (
              <QueuePanel queue={snapshot.queue} busy={busy} send={perform} />
            )}
          </>
        )}
        <footer>
          <span>AI Browser Gateway · v0.1.0</span>
          {popup ? (
            <a href="options.html" target="_blank" rel="noreferrer">
              การตั้งค่า ↗
            </a>
          ) : (
            <span>Local first. Permission by design.</span>
          )}
        </footer>
      </main>
    </div>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing application root');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
