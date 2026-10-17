const iconNames = {
  NATURAL: "Neutral%20Full.png",
  BEAST: "Beast%20Full.png", PLANT: "Plant%20Full.png", STAR: "Star%20Full.png",
  MINERAL: "Mineral%20Full.png", SPIRIT: "Spirit%20Full.png", INTELLECT: "Intel%20Full.png",
};
const requestedId = new URLSearchParams(location.search).get("id") || "1";
const character = window.RNCCharacterStore.getById(requestedId);

function setText(id, value, empty) {
  document.getElementById(id).textContent = value == null || value === "" ? (empty === undefined ? "—" : empty) : String(value);
}

function appendFacts(id, fields) {
  const container = document.getElementById(id);
  fields.forEach(function(field) {
    const line = document.createElement("div");
    const label = document.createElement("dt");
    const value = document.createElement("dd");
    label.textContent = field[0];
    value.textContent = field[1] || "—";
    line.append(label, value);
    container.appendChild(line);
  });
}

function showPanel(name) {
  document.querySelectorAll(".detail-pane").forEach(function(pane) {
    pane.hidden = pane.id !== "panel-" + name;
  });
  document.querySelectorAll(".panel-tabs button").forEach(function(button) {
    button.setAttribute("aria-selected", String(button.dataset.panel === name));
  });
  document.querySelector(".detail-paper").scrollTop = 0;
}

document.querySelectorAll("[data-panel]").forEach(function(button) {
  button.addEventListener("click", function() { showPanel(button.dataset.panel); });
});

const detailCrest = document.querySelector(".detail-crest");
const detailInfoPanel = document.getElementById("detailInfoPanel");
const detailInfoScroll = detailInfoPanel.querySelector(".detail-info-scroll");
let activeDetailSection = "";

function showDetailInfo(sectionName) {
  detailInfoPanel.hidden = false;
  activeDetailSection = sectionName;
  const section = detailInfoPanel.querySelector('[data-detail-entry="' + sectionName + '"]');
  if (section) detailInfoScroll.scrollTop = section.offsetTop - detailInfoScroll.offsetTop;
}

function hideDetailInfo() {
  detailInfoPanel.hidden = true;
  activeDetailSection = "";
}

detailCrest.querySelectorAll("[data-detail-section]").forEach(function(button) {
  button.addEventListener("pointerenter", function(event) {
    if (event.pointerType !== "touch") showDetailInfo(button.dataset.detailSection);
  });
  button.addEventListener("focus", function() {
    if (button.matches(":focus-visible")) showDetailInfo(button.dataset.detailSection);
  });
  button.addEventListener("click", function() {
    if (!matchMedia("(hover: none)").matches) return;
    if (!detailInfoPanel.hidden && activeDetailSection === button.dataset.detailSection) hideDetailInfo();
    else showDetailInfo(button.dataset.detailSection);
  });
});
detailCrest.addEventListener("pointerleave", function() {
  if (!detailCrest.querySelector("[data-detail-section]:focus-visible")) hideDetailInfo();
});
detailCrest.addEventListener("focusout", function(event) {
  if (!detailCrest.contains(event.relatedTarget) && !detailCrest.matches(":hover")) hideDetailInfo();
});
document.addEventListener("pointerdown", function(event) {
  if (!detailCrest.contains(event.target)) hideDetailInfo();
});

if (!character) {
  document.querySelector(".character-scene").replaceChildren();
  const notice = document.createElement("div");
  notice.className = "missing-character";
  notice.textContent = "ไม่พบตัวละครนี้ในคลัง";
  const link = document.createElement("a");
  link.href = "/community/rnc";
  link.textContent = "กลับไปหน้าแกลเลอรี";
  notice.appendChild(link);
  document.querySelector(".character-scene").appendChild(notice);
} else {
  document.title = character.name + " | Reverse : Noir Chronicle";
  setText("fileNumber", String(character.id).startsWith("oc-") ? "OC" : String(character.id).padStart(3, "0"));
  setText("characterName", character.name);
  setText("characterByname", character.byname || "Character Record");
  setText("characterNickname", character.nickname ? "ชื่อเล่น · " + character.nickname : "", "");
  setText("characterEra", "ERA · " + (character.era || "—"));
  const rank = Number(character.rank);
  const hasRank = [4, 5, 6].includes(rank);
  const rankStars = document.getElementById("rankStars");
  rankStars.replaceChildren();
  if (hasRank) {
    rankStars.setAttribute("role", "img");
    rankStars.setAttribute("aria-label", rank + " ดาว");
    for (let index = 0; index < rank; index += 1) {
      const star = document.createElement("img");
      star.src = "/assets/RNCelement/Number%20Star.png";
      star.alt = "";
      star.setAttribute("aria-hidden", "true");
      rankStars.appendChild(star);
    }
  } else {
    rankStars.removeAttribute("role");
    rankStars.removeAttribute("aria-label");
  }
  const arcana = character.race === "Human" ? "NATURAL" : character.arcana;
  setText("ownerName", character.owner);
  setText("characterQuote", character.quote, "เรื่องราวของตัวละครกำลังรอการบันทึก");
  setText("mediumBadgeName", character.mediumName || "Medium");
  setText("mediumTooltipTitle", character.mediumName || "อาวุธประจำตัว");
  setText("mediumTooltipText", character.mediumDescription, "ยังไม่ได้ระบุคำอธิบายอาวุธ");
  setText("skillTooltipAbilityText", character.abilityDescription, "ยังไม่ได้ระบุความสามารถ");
  setText("skillTooltipLimitationsText", character.limitations, "ยังไม่ได้ระบุข้อจำกัด");
  setText("likes", character.likes);
  setText("dislikes", character.dislikes);
  setText("personality", character.personality);
  setText("history", character.history, "ยังไม่ได้บันทึกประวัติของตัวละครนี้");
  setText("other", character.other);

  document.querySelectorAll("[data-skill-card]").forEach(function(card) {
    const artwork = card.querySelector(".skill-card-art");
    const source = Array.isArray(character.skillImages) ? character.skillImages[Number(card.dataset.skillCard)] : "";
    artwork.hidden = !source;
    if (source) artwork.src = source;
  });

  const icon = document.getElementById("arcanaIcon");
  icon.src = "/assets/RNCelement/" + (iconNames[arcana] || "Neutral%20Full.png");
  icon.alt = arcana === "NATURAL" ? "Natural" : (arcana || "Arcana");

  const portrait = document.getElementById("scenePortrait");
  const portraitImage = document.getElementById("scenePortraitImage");
  const fullPortrait = character.image || character.detailImage;
  if (fullPortrait) {
    portrait.style.setProperty("--portrait-ratio", "2 / 3");
    portrait.style.backgroundImage = "none";
    portraitImage.src = fullPortrait;
    portraitImage.hidden = false;
  } else {
    if (String(character.id).startsWith("oc-")) portrait.classList.add("empty-portrait");
    else {
      portrait.style.backgroundPosition = (character.art || "0%") + " center";
      if (character.tint) portrait.style.filter = character.tint;
    }
  }

  const arrival = window.RNCGalleryArrival;
  if (arrival && arrival.id === String(character.id)) {
    requestAnimationFrame(function() {
      const destination = portrait.getBoundingClientRect();
      const offsetX = destination.left + destination.width / 2 - (arrival.left + arrival.width / 2);
      const offsetY = destination.top + destination.height / 2 - (arrival.top + arrival.height / 2);
      const scale = Math.min(1.45, Math.max(1.15, destination.width / arrival.width * .46));
      const root = document.documentElement;
      root.style.setProperty("--arrival-dx", offsetX + "px");
      root.style.setProperty("--arrival-dy", offsetY + "px");
      root.style.setProperty("--arrival-scale", String(scale));
      requestAnimationFrame(function() { root.classList.add("arrival-running"); });
    });
  }

  const tags = document.getElementById("roleTags");
  [character.position, character.playstyle, character.race].filter(Boolean).forEach(function(tag) {
    const node = document.createElement("span");
    node.textContent = tag;
    tags.appendChild(node);
  });

  const stats = character.stats || {};
  const template = window.RNCCharacterStore.template;
  const hasStats = template.stats.some(function(stat) { return stats[stat] != null; });
  const grid = document.getElementById("statGrid");
  const total = template.stats.reduce(function(sum, stat) {
    const line = document.createElement("div");
    const label = document.createElement("span");
    const value = document.createElement("strong");
    label.textContent = stat;
    value.textContent = Number.isFinite(Number(stats[stat])) ? String(stats[stat]) : "—";
    line.append(label, value);
    grid.appendChild(line);
    return sum + (Number(stats[stat]) || 0);
  }, 0);
  setText("statTotal", hasStats ? "TOTAL " + total : "—");

  const labels = {
    name: "NAME – SURNAME", nickname: "NICKNAME", age: "AGE", gender: "GENDER",
    nationality: "NATIONALITY", heightWeight: "HEIGHT / WEIGHT", race: "RACE", position: "POSITION",
    era: "ERA", playstyle: "สายการเล่น", status: "สถานะ", contact: "ช่องทางติดต่อ", discord: "Discord",
  };
  appendFacts("identityFacts", ["name", ...template.identity, "era"].map(function(key) {
    return [labels[key], character[key]];
  }));
  appendFacts("contactFacts", template.contact.filter(function(key) { return key !== "other"; }).map(function(key) {
    return [labels[key], character[key]];
  }));

  if (String(character.id).startsWith("oc-")) {
    const edit = document.getElementById("editCharacter");
    edit.href = "/community/rnc/editor?id=" + encodeURIComponent(character.id);
    edit.hidden = false;
  }
}
