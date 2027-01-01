document.addEventListener("DOMContentLoaded", () => {
  const schoolSelect = document.getElementById("schoolSelect");
  const titleInput = document.getElementById("titleInput");
  const bodyInput = document.getElementById("bodyInput");
  const sheetTitle = document.getElementById("sheetTitle");
  const sheetSchool = document.getElementById("sheetSchool");
  const sheetBody = document.getElementById("sheetBody");
  const printBtn = document.getElementById("printBtn");

  if (schoolSelect && titleInput && bodyInput && sheetTitle && sheetSchool && sheetBody) {
    function syncSheet() {
      sheetTitle.textContent = titleInput.value.trim() || "إعلان مدرسي";
      sheetSchool.textContent = "الجهة: " + schoolSelect.value + " — مدارس البطمة";
      sheetBody.textContent = bodyInput.value.trim();
    }
    [schoolSelect, titleInput, bodyInput].forEach(el => el.addEventListener("input", syncSheet));
    if (printBtn) {
      printBtn.addEventListener("click", () => {
        syncSheet();
        window.print();
      });
    }
    syncSheet();
  }
});
