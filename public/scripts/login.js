document.addEventListener("DOMContentLoaded", function () {
  const btn = document.getElementById("loginBtn");
  const statusEl = document.getElementById("loginStatus");
  const userEl = document.getElementById("username");
  const passEl = document.getElementById("password");

  async function login() {
    statusEl.textContent = "Đang đăng nhập...";
    try {
      const res = await fetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: userEl.value, password: passEl.value })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || ("HTTP " + res.status));
      if (data?.token) {
        try { sessionStorage.setItem("jwt", data.token); } catch {}
      }
      statusEl.textContent = "Đăng nhập thành công. Đang chuyển hướng...";
      setTimeout(() => {
        window.location.href = "/";
      }, 500);
    } catch (err) {
      statusEl.textContent = "Lỗi: " + err.message;
    }
  }

  btn.addEventListener("click", login);
  passEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") login();
  });
});


