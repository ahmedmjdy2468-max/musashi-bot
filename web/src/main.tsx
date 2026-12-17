import { Component, StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MusashiInstall } from "./MusashiInstall";

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return (
      <main style={{ padding: 32, fontFamily: "'IBM Plex Sans Arabic','Segoe UI',Tahoma,sans-serif", fontSize: 16, lineHeight: 1.8, direction: "rtl", textAlign: "center" }}>
        <h1>حدث خطأ في الواجهة</h1>
        <p>أعد تحميل الصفحة. إن تكرر الخطأ، امسح تفضيلات الموقع من المتصفح أو أبلغ المطور.</p>
        <button type="button" onClick={() => window.location.reload()}>إعادة التحميل</button>
      </main>
    );
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><ErrorBoundary><MusashiInstall /></ErrorBoundary></StrictMode>,
);
