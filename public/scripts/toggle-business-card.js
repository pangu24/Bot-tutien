document.addEventListener("DOMContentLoaded", function () {
  const businessCardCheckbox = document.getElementById("toggleBusinessCard");
  if (!businessCardCheckbox) return;

  async function loadState() {
    try {
      const res = await fetch("/api/manager", { headers: { "Accept": "application/json" } });
      const data = await res.json();
      if (res.ok && data.success) {
        businessCardCheckbox.checked = !!data.data.sendBusinessCardEnabled;
      }
    } catch {}
  }

  async function saveState(url, enabled, checkbox) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled })
      });
      if (!res.ok) {
        throw new Error("Request failed");
      }
    } catch {
      if (checkbox) {
        checkbox.checked = !enabled;
      }
    }
  }

  businessCardCheckbox.addEventListener("change", () => {
    saveState("/api/manager/business-card", businessCardCheckbox.checked, businessCardCheckbox);
  });

  loadState();
});


