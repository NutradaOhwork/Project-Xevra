const form = document.getElementById("characterForm");
const preview = document.getElementById("portraitPreviewArt");
const fileInput = document.getElementById("portraitFile");
const cropButton = document.getElementById("cropPortrait");
const cropDialog = document.getElementById("cropDialog");
const cropCanvas = document.getElementById("cropCanvas");
const cropContext = cropCanvas.getContext("2d");
const cropZoom = document.getElementById("cropZoom");
const regularArcanaOptions = Array.from(document.querySelectorAll(".arcana-option:not(.natural-option)"));
const naturalArcanaOption = document.querySelector(".arcana-option.natural-option");
const template = window.RNCCharacterStore.template;
const textFields = Object.entries(template).filter(function(group) { return group[0] !== "stats"; })
  .flatMap(function(group) { return group[1]; });
const existingId = new URLSearchParams(location.search).get("id");
const existing = existingId && String(existingId).startsWith("oc-")
  ? window.RNCCharacterStore.getById(existingId) : null;
const skillImages = Array.from({ length: 3 }, function(_, index) {
  return existing && Array.isArray(existing.skillImages) ? existing.skillImages[index] || "" : "";
});
let previousArcana = existing && existing.arcana && existing.arcana !== "NATURAL" ? existing.arcana : "SPIRIT";
let portraitImage = existing && existing.image ? existing.image : "";
let galleryImage = existing && existing.galleryImage ? existing.galleryImage : "";
let galleryCrop = existing && existing.galleryCrop ? existing.galleryCrop : null;
let cropSource = null;
let cropOffsetX = 0;
let cropOffsetY = 0;
let cropDrag = null;

function setError(message) {
  const error = document.getElementById("saveError");
  error.textContent = message;
  error.hidden = !message;
}

function updatePreview(source) {
  if (!source) {
    preview.style.removeProperty("background-image");
    preview.style.removeProperty("background-size");
    return;
  }
  preview.style.backgroundImage = "url(" + JSON.stringify(source) + ")";
  preview.style.backgroundSize = "contain";
  preview.style.backgroundPosition = "center";
}

function updateSkillPreviews() {
  document.querySelectorAll("[data-skill-editor-art]").forEach(function(image) {
    const source = skillImages[Number(image.dataset.skillEditorArt)] || "";
    image.hidden = !source;
    if (source) image.src = source;
    else image.removeAttribute("src");
    const card = image.closest(".skill-upload-card");
    if (card) card.dataset.hasImage = String(Boolean(source));
  });
}

function updateCropButton() {
  cropButton.disabled = !portraitImage.startsWith("data:image/");
  cropButton.textContent = galleryImage ? "ปรับภาพ Gallery อีกครั้ง" : "จัดภาพสำหรับ Gallery";
}

function updateArcanaForRace() {
  const isHuman = form.elements.race.value === "Human";
  form.elements.position.required = !isHuman;
  if (isHuman && form.elements.arcana.value !== "NATURAL") previousArcana = form.elements.arcana.value || previousArcana;
  regularArcanaOptions.forEach(function(option) {
    option.hidden = isHuman;
    option.querySelector("input").disabled = isHuman;
  });
  naturalArcanaOption.hidden = !isHuman;
  naturalArcanaOption.querySelector("input").disabled = !isHuman;
  const selected = isHuman ? "NATURAL" : previousArcana;
  const input = Array.from(form.querySelectorAll('input[name="arcana"]'))
    .find(function(option) { return option.value === selected && !option.disabled; });
  if (input) input.checked = true;
}

function cropDimensions() {
  const scale = Math.max(cropCanvas.width / cropSource.width, cropCanvas.height / cropSource.height) * Number(cropZoom.value);
  return { width: cropSource.width * scale, height: cropSource.height * scale };
}

function drawCrop() {
  if (!cropSource) return;
  const dimensions = cropDimensions();
  const maxX = (dimensions.width - cropCanvas.width) / 2;
  const maxY = (dimensions.height - cropCanvas.height) / 2;
  cropOffsetX = Math.max(-maxX, Math.min(maxX, cropOffsetX));
  cropOffsetY = Math.max(-maxY, Math.min(maxY, cropOffsetY));
  cropContext.clearRect(0, 0, cropCanvas.width, cropCanvas.height);
  cropContext.drawImage(cropSource,
    (cropCanvas.width - dimensions.width) / 2 + cropOffsetX,
    (cropCanvas.height - dimensions.height) / 2 + cropOffsetY,
    dimensions.width, dimensions.height);
}

function openCrop() {
  if (!portraitImage.startsWith("data:image/")) return;
  const image = new Image();
  image.onload = function() {
    cropSource = image;
    cropOffsetX = galleryCrop ? galleryCrop.x : 0;
    cropOffsetY = galleryCrop ? galleryCrop.y : 0;
    cropZoom.value = galleryCrop ? galleryCrop.zoom : "1";
    drawCrop();
    if (!cropDialog.open) cropDialog.showModal();
  };
  image.onerror = function() { setError("เปิดรูปเพื่อจัดภาพ Gallery ไม่สำเร็จ"); };
  image.src = portraitImage;
}

function updateTotal() {
  const total = template.stats.reduce(function(sum, key) {
    return sum + (Number(form.elements[key].value) || 0);
  }, 0);
  document.getElementById("statsTotal").textContent = "TOTAL " + total;
}

function scaleImage(file, options) {
  const settings = options || {};
  const maxWidth = settings.maxWidth || 1000;
  const maxHeight = settings.maxHeight || 1400;
  const quality = settings.quality || .78;
  return new Promise(function(resolve, reject) {
    if (file.size > 6 * 1024 * 1024) {
      reject(new Error("รูปมีขนาดเกิน 6 MB กรุณาเลือกรูปที่เล็กลง"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = function() { reject(new Error("อ่านไฟล์รูปไม่สำเร็จ")); };
    reader.onload = function() {
      const image = new Image();
      image.onerror = function() { reject(new Error("ไฟล์นี้ไม่ใช่รูปที่แสดงได้")); };
      image.onload = function() {
        const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext("2d");
        if (file.type === "image/jpeg") {
          context.fillStyle = "#1b1b1d";
          context.fillRect(0, 0, canvas.width, canvas.height);
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL(file.type === "image/jpeg" ? "image/jpeg" : "image/webp", quality));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

fileInput.addEventListener("change", async function() {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  try {
    portraitImage = await scaleImage(file);
    galleryImage = "";
    galleryCrop = null;
    fileInput.value = "";
    updatePreview(portraitImage);
    updateCropButton();
    setError("");
    openCrop();
  } catch (error) {
    fileInput.value = "";
    setError(error.message);
  }
});

document.querySelectorAll("[data-skill-upload-trigger]").forEach(function(button) {
  button.addEventListener("click", function() {
    const index = Number(button.dataset.skillUploadTrigger);
    const input = document.querySelector('[data-skill-editor-input="' + index + '"]');
    if (input) input.click();
  });
});

document.querySelectorAll("[data-skill-editor-input]").forEach(function(input) {
  input.addEventListener("change", async function() {
    const file = input.files && input.files[0];
    const index = Number(input.dataset.skillEditorInput);
    if (!file) return;
    try {
      skillImages[index] = await scaleImage(file, { maxWidth: 640, maxHeight: 900, quality: .72 });
      updateSkillPreviews();
      setError("");
    } catch (error) {
      setError(error.message);
    }
    input.value = "";
  });
});

document.querySelectorAll("[data-skill-editor-remove]").forEach(function(button) {
  button.addEventListener("click", function() {
    skillImages[Number(button.dataset.skillEditorRemove)] = "";
    updateSkillPreviews();
  });
});

document.getElementById("removePortrait").addEventListener("click", function() {
  portraitImage = "";
  galleryImage = "";
  galleryCrop = null;
  fileInput.value = "";
  updatePreview("");
  updateCropButton();
});
cropButton.addEventListener("click", openCrop);
document.getElementById("closeCrop").addEventListener("click", function() { cropDialog.close(); });
document.getElementById("cancelCrop").addEventListener("click", function() { cropDialog.close(); });
document.getElementById("applyCrop").addEventListener("click", function() {
  drawCrop();
  galleryImage = cropCanvas.toDataURL("image/webp", .82);
  galleryCrop = { zoom: Number(cropZoom.value), x: cropOffsetX, y: cropOffsetY };
  updateCropButton();
  cropDialog.close();
});
cropZoom.addEventListener("input", drawCrop);
cropCanvas.addEventListener("pointerdown", function(event) {
  cropCanvas.setPointerCapture(event.pointerId);
  cropDrag = { x: event.clientX, y: event.clientY };
});
cropCanvas.addEventListener("pointermove", function(event) {
  if (!cropDrag) return;
  const bounds = cropCanvas.getBoundingClientRect();
  cropOffsetX += (event.clientX - cropDrag.x) * cropCanvas.width / bounds.width;
  cropOffsetY += (event.clientY - cropDrag.y) * cropCanvas.height / bounds.height;
  cropDrag = { x: event.clientX, y: event.clientY };
  drawCrop();
});
cropCanvas.addEventListener("pointerup", function() { cropDrag = null; });
cropCanvas.addEventListener("pointercancel", function() { cropDrag = null; });
template.stats.forEach(function(key) {
  form.elements[key].addEventListener("input", updateTotal);
});
form.elements.race.addEventListener("change", updateArcanaForRace);
form.elements.era.addEventListener("input", function() {
  const digits = this.value.replace(/\D/g, "").slice(0, 4);
  if (this.value !== digits) this.value = digits;
});

if (existing) {
  document.title = "Edit " + existing.name + " | Reverse : Noir Chronicle";
  document.getElementById("editorHeading").textContent = "Edit Character";
  document.getElementById("editorMode").textContent = "EDIT CHARACTER FILE";
  document.getElementById("saveCharacter").textContent = "บันทึกการแก้ไข";
  Object.keys(existing).forEach(function(key) {
    if (key !== "arcana" && form.elements[key] && typeof existing[key] === "string") {
      const control = form.elements[key];
      if (control.tagName === "SELECT" && existing[key] && !Array.from(control.options).some(function(option) { return option.value === existing[key]; })) {
        control.add(new Option(existing[key], existing[key]));
      }
      control.value = key === "era" ? String(existing[key]).replace(/\D/g, "").slice(0, 4) : existing[key];
    }
  });
  const selectedArcana = Array.from(form.querySelectorAll('input[name="arcana"]'))
    .find(function(input) { return input.value === existing.arcana; });
  if (selectedArcana) selectedArcana.checked = true;
  template.stats.forEach(function(key) {
    form.elements[key].value = existing.stats && existing.stats[key] != null ? existing.stats[key] : 0;
  });
  if (existing.image) updatePreview(existing.image);
  updateTotal();
}
updateCropButton();
updateArcanaForRace();
updateSkillPreviews();

form.addEventListener("submit", function(event) {
  event.preventDefault();
  setError("");

  const fields = [...textFields, "byname", "arcana"];
  const record = {};
  fields.forEach(function(key) { record[key] = String(form.elements[key].value || "").trim(); });
  if (record.race === "Human") record.arcana = "NATURAL";
  record.rank = window.RNCCharacterStore.getRank(record);
  record.stats = {};
  template.stats.forEach(function(key) {
    record.stats[key] = Math.max(0, Number(form.elements[key].value) || 0);
  });
  record.image = portraitImage;
  record.galleryImage = galleryImage;
  record.galleryCrop = galleryCrop;
  record.skillImages = skillImages.slice();
  record.art = existing ? existing.art : "0%";
  if (existing) record.id = existing.id;

  try {
    const saved = window.RNCCharacterStore.save(record);
    location.href = "/community/rnc/character?id=" + encodeURIComponent(saved.id);
  } catch {
    setError("บันทึกในเบราว์เซอร์ไม่สำเร็จ พื้นที่เก็บข้อมูลอาจเต็ม ลองใช้รูปที่เล็กลง");
  }
});
