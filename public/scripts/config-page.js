document.addEventListener("DOMContentLoaded", function () {
  const editor = document.getElementById("configEditor");
  const loadBtn = document.getElementById("loadConfig");
  const saveBtn = document.getElementById("saveConfig");
  const staticBtn = document.getElementById("staticBtn");
  const statusEl = document.getElementById("configStatus");

  async function loadConfig() {
    statusEl.textContent = "Đang tải...";
    try {
      const res = await fetch("/api/web-config", { headers: { "Accept": "application/json" } });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      editor.value = JSON.stringify(json, null, 2);
      statusEl.textContent = "Đã tải cấu hình.";
    } catch (err) {
      statusEl.textContent = "Lỗi tải: " + err.message;
    }
  }

  async function saveConfig() {
    statusEl.textContent = "Đang lưu...";
    try {
      const data = JSON.parse(editor.value);
      const res = await fetch("/api/web-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json();
      if (!res.ok || !result.success) throw new Error(result.message || ("HTTP " + res.status));
      statusEl.textContent = "Đã lưu cấu hình.";
    } catch (err) {
      statusEl.textContent = "Lỗi lưu: " + err.message;
    }
  }

  async function openStatic() {
    try {
      // Mở trang monitoring trong tab mới
      window.open("/monitoring.html", "_blank");
    } catch (err) {
      statusEl.textContent = "Lỗi mở static: " + err.message;
    }
  }

  loadBtn.addEventListener("click", loadConfig);
  saveBtn.addEventListener("click", saveConfig);
  staticBtn.addEventListener("click", openStatic);

  loadConfig();
});


