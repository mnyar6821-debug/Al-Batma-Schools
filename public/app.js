
"use strict";

let selectedSchool = "";
let selectedRole = "";

const loginSection = document.getElementById("loginSection");
const loginSchool = document.getElementById("loginSchool");
const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");

function chooseSchool(school) {
  selectedSchool = school;
  showLogin();
}

function chooseRole(role) {
  selectedRole = role;
  showLogin();
}

function showLogin() {
  loginSchool.textContent =
    selectedSchool || "مدارس البطمة";

  loginSection.hidden = false;
  loginMessage.textContent = "";

  loginSection.scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
}

loginForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  const username = document.getElementById("username").value.trim();
  const password = document.getElementById("password").value;

  loginMessage.textContent = "جارٍ التحقق من بيانات الدخول...";

  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        username,
        password
      })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "بيانات الدخول غير صحيحة.");
    }

    if (result.token) {
      sessionStorage.setItem("alBatmaToken", result.token);
    }

    loginMessage.textContent =
      "تم تسجيل الدخول بنجاح. يجري تجهيز بوابة المستخدم.";

  } catch (error) {
    loginMessage.textContent =
      error.message || "تعذر الاتصال بالخادم.";
  }
});
