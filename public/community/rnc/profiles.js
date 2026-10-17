// Character archive UI. Character drafts remain browser-local until database storage is ready.
const ARCANA_ICONS = {
  NATURAL: "Neutral%20Full.png",
  BEAST: "Beast.png",
  PLANT: "Plant.png",
  STAR: "Star.png",
  MINERAL: "Mineral.png",
  SPIRIT: "Spirit.png",
  INTELLECT: "Intel.png",
};
const ARCANA_TONES = {
  NATURAL:   { hover: "rgba(138, 129, 135, .66)" },
  BEAST:     { hover: "rgba(174, 43, 51, .68)" },
  PLANT:     { hover: "rgba(35, 112, 60, .68)" },
  STAR:      { hover: "rgba(59, 111, 165, .7)" },
  MINERAL:   { hover: "rgba(129, 94, 50, .7)" },
  SPIRIT:    { hover: "rgba(120, 57, 129, .7)" },
  INTELLECT: { hover: "rgba(137, 122, 48, .7)" },
};
const RANK_FRAMES = {
  4: "4%20Star.png",
  5: "5%20Star.png",
  6: "6%20Star.png",
};
// Card frame colors follow only the standard 4–6 star ranks. Staff roles are separate.
const RANK_TONES = {
  4: { edge: "#a47bc0", glow: "rgba(157, 105, 186, .5)" },
  5: { edge: "#e1bd58", glow: "rgba(218, 176, 64, .48)" },
  6: { edge: "#e78c48", glow: "rgba(222, 112, 47, .5)" },
};
const UNRANKED_TONE = { edge: "#77716b", glow: "rgba(119, 113, 107, .25)" };

const characters = window.RNCCharacterStore.getAll();
const archiveCategories = ["Head Director", "Director", "Character", "NPC", "Magus", "Monster"];
const archiveViews = {
  all: archiveCategories,
  "character-index": ["Character"],
  npc: ["Head Director", "Director", "NPC"],
  "magus-monster": ["Magus", "Monster"],
};

const state = {
  member: false,
  owned: [],
  filters: { arcana: "all", race: "all", rank: "all" },
  query: "",
  archiveView: "all",
};
const overlay = document.getElementById("modalOverlay");
const modalIds = ["loginModal", "deniedModal", "chooseModal"];

function characterArcana(character) {
  return character.race === "Human" ? "NATURAL" : character.arcana;
}

function archiveCategory(character) {
  const candidate = character.archiveCategory || character.archiveType || character.category;
  if (archiveCategories.includes(candidate)) return candidate;
  const role = character.staffRole || character.communityRole || character.position;
  if (role === "Head Director" || role === "Director") return role;
  return "Character";
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function showModal(id) {
  modalIds.forEach(function(modalId) {
    document.getElementById(modalId).hidden = modalId !== id;
  });
  overlay.hidden = false;
}

function closeModal() {
  overlay.hidden = true;
}

function makeCharacterCard(character) {
  const cell = element("div", "card-cell");
  const button = element("button", "character-card");
  button.type = "button";
  const arcana = characterArcana(character);
  const tone = ARCANA_TONES[arcana] || ARCANA_TONES.NATURAL;
  const rank = [4, 5, 6].includes(Number(character.rank)) ? Number(character.rank) : null;
  const rankTone = RANK_TONES[rank] || UNRANKED_TONE;
  button.dataset.arcana = arcana;
  button.dataset.rank = rank == null ? "" : String(rank);
  button.style.setProperty("--arcana-hover", tone.hover);
  button.style.setProperty("--rank-edge", rankTone.edge);
  button.style.setProperty("--rank-glow", rankTone.glow);
  button.setAttribute("aria-label", "ดูโปรไฟล์ " + character.name);

  const art = element("span", "card-art");
  art.style.setProperty("--portrait-position", character.art);
  const galleryArt = character.galleryImage || character.image;
  const detailArt = character.image || character.detailImage;
  let portraitPreload;
  let portraitReady;
  const preloadPortrait = function() {
    if (!detailArt || detailArt === galleryArt) return Promise.resolve();
    if (!portraitReady) {
      portraitPreload = new Image();
      portraitPreload.src = detailArt;
      portraitReady = portraitPreload.decode().catch(function() {});
    }
    return portraitReady;
  };
  if (detailArt && detailArt !== galleryArt) {
    button.addEventListener("pointerenter", preloadPortrait, { once: true });
    button.addEventListener("focus", preloadPortrait, { once: true });
  }
  if (String(character.id).startsWith("oc-") && !galleryArt) art.classList.add("empty-portrait");
  if (galleryArt) {
    art.style.backgroundImage = "url(" + JSON.stringify(galleryArt) + ")";
    art.style.backgroundSize = "cover";
    art.style.backgroundPosition = "center";
  }
  if (character.tint) art.style.filter = character.tint;
  const rankFrame = document.createElement("img");
  rankFrame.className = "card-rank-frame";
  rankFrame.alt = "";
  rankFrame.setAttribute("aria-hidden", "true");
  rankFrame.src = "/assets/RNCelement/" + RANK_FRAMES[rank || 6];
  const affinity = element("span", "card-affinity");
  affinity.dataset.arcana = arcana;
  const icon = document.createElement("img");
  icon.alt = "";
  icon.src = "/assets/RNCelement/" + (ARCANA_ICONS[arcana] || "Neutral%20Full.png");
  affinity.appendChild(icon);

  const text = element("span", "card-name-wrap");
  text.appendChild(element("span", "card-byname", character.byname));
  text.appendChild(element("span", "card-name", character.name));
  text.appendChild(element("span", "card-owner", character.owner));
  button.append(art, affinity, text);
  if (rank != null) button.insertBefore(rankFrame, affinity);
  button.addEventListener("click", function() {
    const destination = "/community/rnc/character?id=" + encodeURIComponent(character.id);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      location.href = destination;
      return;
    }
    if (document.body.classList.contains("archive-opening")) return;
    document.body.classList.add("archive-opening");
    cell.classList.add("is-opening");
    button.classList.add("is-opening");
    Promise.all([
      new Promise(function(resolve) { window.setTimeout(resolve, 140); }),
      Promise.race([
        preloadPortrait(),
        new Promise(function(resolve) { window.setTimeout(resolve, 900); }),
      ]),
    ]).then(function() {
      try {
        const bounds = button.getBoundingClientRect();
        const artworkStyle = getComputedStyle(art);
        sessionStorage.removeItem("rnc-gallery-entry-visual");
        sessionStorage.setItem("rnc-gallery-entry", String(character.id));
        sessionStorage.setItem("rnc-gallery-entry-visual", JSON.stringify({
          id: String(character.id),
          left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height,
          image: artworkStyle.backgroundImage,
          size: artworkStyle.backgroundSize,
          position: artworkStyle.backgroundPosition,
          filter: artworkStyle.filter,
          edge: rankTone.edge,
        }));
      } catch {}
      location.href = destination;
    });
  });
  cell.appendChild(button);
  return cell;
}

function renderCards() {
  const matches = characters.filter(function(character) {
    return (state.filters.arcana === "all" || characterArcana(character) === state.filters.arcana)
      && (state.filters.race === "all" || character.race === state.filters.race)
      && (state.filters.rank === "all" || character.rank === Number(state.filters.rank))
      && (!state.query || (character.name + " " + character.byname).toLowerCase().includes(state.query));
  });
  const visibleCategories = archiveViews[state.archiveView] || archiveViews.all;
  document.querySelectorAll("[data-archive-section]").forEach(function(section) {
    const category = section.dataset.archiveSection;
    section.hidden = !visibleCategories.includes(category);
    const categoryMatches = matches.filter(function(character) { return archiveCategory(character) === category; });
    const grid = section.querySelector("[data-card-grid]");
    const empty = section.querySelector(".archive-section-empty");
    const hasCategoryProfiles = characters.some(function(character) { return archiveCategory(character) === category; });
    section.classList.toggle("is-empty-section", !hasCategoryProfiles);
    grid.replaceChildren();
    categoryMatches.forEach(function(character, index) {
      const card = makeCharacterCard(character);
      card.style.setProperty("--archive-card-index", String(index));
      grid.appendChild(card);
    });
    section.querySelector("[data-section-count]").textContent = String(categoryMatches.length);
    empty.hidden = categoryMatches.length > 0 || !hasCategoryProfiles;
    if (!categoryMatches.length && hasCategoryProfiles) empty.textContent = "No profiles match the current filters.";
  });
  document.querySelectorAll("[data-archive-target]").forEach(function(tab) {
    tab.hidden = !visibleCategories.includes(tab.dataset.archiveTarget);
  });
  syncActiveArchiveTab();
}

function setActiveArchiveTab(category) {
  document.querySelectorAll("[data-archive-target]").forEach(function(tab) {
    if (tab.hidden) return;
    if (tab.dataset.archiveTarget === category) tab.setAttribute("aria-current", "location");
    else tab.removeAttribute("aria-current");
  });
}

function syncActiveArchiveTab() {
  const scroller = document.getElementById("cardScroll");
  if (!scroller) return;
  const sections = Array.from(document.querySelectorAll("[data-archive-section]:not([hidden])"));
  if (!sections.length) return;
  const maxScrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  if (maxScrollTop > 4 && scroller.scrollTop >= maxScrollTop - 4) {
    setActiveArchiveTab(sections[sections.length - 1].dataset.archiveSection);
    return;
  }
  const anchor = scroller.getBoundingClientRect().top + 52;
  let active = sections[0];
  sections.forEach(function(section) {
    if (section.getBoundingClientRect().top <= anchor) {
      active = section;
    }
  });
  if (active) setActiveArchiveTab(active.dataset.archiveSection);
}

function renderSlots() {
  const grid = document.getElementById("slotGrid");
  grid.replaceChildren();
  document.getElementById("chooseCopy").textContent = state.owned.length
    ? "เลือกตัวละครของคุณ หรือเพิ่มช่องใหม่ แล้วปิดหน้าต่างนี้เพื่อดูตัวละครของสมาชิกคนอื่น"
    : "ยังไม่มีตัวละครของคุณในคลัง กด Add Slot เพื่อเริ่มสร้างตัวละครแรก";
  state.owned.forEach(function(id) {
    const character = characters.find(function(item) { return item.id === id; });
    if (!character) return;
    const button = element("button", "slot-card");
    button.type = "button";
    const art = element("span", "card-art");
    art.style.setProperty("--portrait-position", character.art);
    const galleryArt = character.galleryImage || character.image;
    if (String(character.id).startsWith("oc-") && !galleryArt) art.classList.add("empty-portrait");
    if (galleryArt) {
      art.style.backgroundImage = "url(" + JSON.stringify(galleryArt) + ")";
      art.style.backgroundSize = "cover";
      art.style.backgroundPosition = "center";
    }
    button.append(art, element("span", "", character.name));
    button.addEventListener("click", function() {
      location.href = "/community/rnc/character?id=" + encodeURIComponent(id);
    });
    grid.appendChild(button);
  });
  const add = element("button", "slot-card add");
  add.type = "button";
  add.append(element("span", "", "+"), element("span", "", "Add Slot"));
  add.addEventListener("click", function() { location.href = "/community/rnc/editor"; });
  grid.appendChild(add);
}

function showChoose() {
  if (!state.member) {
    location.href = "/community";
    return;
  }
  renderSlots();
  showModal("chooseModal");
}

function applyMemberSession(session) {
  state.member = true;
  state.owned = window.RNCCharacterStore.getOwned();
  document.getElementById("memberButton").textContent = "@" + session.name;
  renderCards();
  closeModal();
}

function closeFilters(except) {
  document.querySelectorAll(".filter-group").forEach(function(group) {
    if (group === except) return;
    group.classList.remove("open");
    group.querySelector(".filter-popover").hidden = true;
    group.querySelector("button").setAttribute("aria-expanded", "false");
  });
}

const archiveFilterButton = document.getElementById("archiveFilterButton");
const archiveFilterMenu = document.getElementById("archiveFilterMenu");
const cardScroll = document.getElementById("cardScroll");
const archiveIndexTabs = document.getElementById("archiveIndexTabs");

if ("IntersectionObserver" in window) {
  const archiveRevealObserver = new IntersectionObserver(function(entries) {
    entries.forEach(function(entry) {
      entry.target.classList.toggle("is-visible", entry.isIntersecting);
    });
  }, { root: cardScroll, threshold: 0.08, rootMargin: "0px 0px -8% 0px" });
  document.querySelectorAll(".archive-section").forEach(function(section) {
    archiveRevealObserver.observe(section);
  });
} else {
  document.querySelectorAll(".archive-section").forEach(function(section) {
    section.classList.add("is-visible");
  });
}

function scrollToArchiveCategory(category) {
  const section = document.querySelector('[data-archive-section="' + category + '"]');
  if (!section || section.hidden) return;
  const offset = section.getBoundingClientRect().top - cardScroll.getBoundingClientRect().top;
  cardScroll.scrollTo({ top: cardScroll.scrollTop + offset - 12, behavior: "smooth" });
  setActiveArchiveTab(category);
}

function closeArchiveMenu() {
  if (archiveFilterMenu.open) archiveFilterMenu.close();
  archiveFilterButton.setAttribute("aria-expanded", "false");
}

archiveFilterButton.addEventListener("click", function() {
  const shouldOpen = !archiveFilterMenu.open;
  closeFilters();
  if (shouldOpen) archiveFilterMenu.showModal();
  else closeArchiveMenu();
  archiveFilterButton.setAttribute("aria-expanded", String(shouldOpen));
});

archiveFilterMenu.addEventListener("close", function() {
  archiveFilterButton.setAttribute("aria-expanded", "false");
});
archiveFilterMenu.querySelector("[data-archive-close]").addEventListener("click", closeArchiveMenu);
archiveFilterMenu.addEventListener("click", function(event) {
  if (event.target === archiveFilterMenu) closeArchiveMenu();
});

archiveFilterMenu.querySelectorAll("[data-archive-view]").forEach(function(option) {
  option.addEventListener("click", function() {
    state.archiveView = option.dataset.archiveView;
    archiveFilterMenu.querySelectorAll("[data-archive-view]").forEach(function(item) {
      const selected = item === option;
      item.classList.toggle("selected", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    closeArchiveMenu();
    cardScroll.scrollTop = 0;
    renderCards();
  });
});

archiveIndexTabs.querySelectorAll("[data-archive-target]").forEach(function(tab) {
  tab.addEventListener("click", function() {
    scrollToArchiveCategory(tab.dataset.archiveTarget);
  });
});
let archiveRailPointerActive = false;
archiveIndexTabs.addEventListener("pointerdown", function(event) {
  const star = event.target.closest(".archive-star-button");
  if (!star || (event.pointerType === "mouse" && event.button !== 0)) return;
  event.preventDefault();
  archiveRailPointerActive = true;
  archiveIndexTabs.classList.add("is-dragging");
  archiveIndexTabs.setPointerCapture(event.pointerId);
  scrollToArchiveCategory(star.dataset.archiveTarget);
});
archiveIndexTabs.addEventListener("pointermove", function(event) {
  if (!archiveRailPointerActive) return;
  const hovered = document.elementFromPoint(event.clientX, event.clientY);
  const star = hovered && hovered.closest(".archive-star-button");
  if (star && star.getAttribute("aria-current") !== "location") {
    scrollToArchiveCategory(star.dataset.archiveTarget);
  }
});
function releaseArchiveRailPointer() {
  archiveRailPointerActive = false;
  archiveIndexTabs.classList.remove("is-dragging");
}
archiveIndexTabs.addEventListener("pointerup", releaseArchiveRailPointer);
archiveIndexTabs.addEventListener("pointercancel", releaseArchiveRailPointer);
archiveIndexTabs.addEventListener("lostpointercapture", releaseArchiveRailPointer);
let archiveWheelCooldown = 0;
archiveIndexTabs.addEventListener("wheel", function(event) {
  const direction = Math.sign(event.deltaY);
  if (!direction) return;
  event.preventDefault();
  const tabs = Array.from(archiveIndexTabs.querySelectorAll("[data-archive-target]:not([hidden])"));
  const activeIndex = tabs.findIndex(function(tab) { return tab.getAttribute("aria-current") === "location"; });
  const nextIndex = Math.max(0, Math.min(tabs.length - 1, (activeIndex < 0 ? 0 : activeIndex) + direction));
  const now = performance.now();
  if (nextIndex === activeIndex || now < archiveWheelCooldown) return;
  archiveWheelCooldown = now + 360;
  scrollToArchiveCategory(tabs[nextIndex].dataset.archiveTarget);
}, { passive: false });
cardScroll.addEventListener("scroll", syncActiveArchiveTab, { passive: true });

document.querySelectorAll(".filter-group").forEach(function(group) {
  const opener = group.querySelector("button");
  const popover = group.querySelector(".filter-popover");
  opener.addEventListener("click", function() {
    const shouldOpen = popover.hidden;
    closeFilters();
    group.classList.toggle("open", shouldOpen);
    popover.hidden = !shouldOpen;
    opener.setAttribute("aria-expanded", String(shouldOpen));
  });
  popover.querySelectorAll("[data-option]").forEach(function(option) {
    option.addEventListener("click", function() {
      state.filters[group.dataset.filterGroup] = option.dataset.option;
      popover.querySelectorAll("[data-option]").forEach(function(item) {
        item.classList.toggle("selected", item === option);
      });
      closeFilters();
      renderCards();
      document.getElementById("cardScroll").scrollTop = 0;
    });
  });
});

document.addEventListener("click", function(event) {
  if (!event.target.closest(".filter-group")) closeFilters();
});
document.getElementById("memberButton").addEventListener("click", showChoose);
document.getElementById("discordButton").addEventListener("click", function() { location.href = "/community"; });
document.getElementById("deniedBackButton").addEventListener("click", function() { location.href = "/community"; });
document.querySelectorAll("[data-close]").forEach(function(button) {
  button.addEventListener("click", closeModal);
});
document.getElementById("searchButton").addEventListener("click", function() {
  const field = document.getElementById("searchField");
  field.hidden = !field.hidden;
  this.setAttribute("aria-expanded", String(!field.hidden));
  if (field.hidden) {
    field.value = "";
    state.query = "";
    renderCards();
  } else field.focus();
});
document.getElementById("searchField").addEventListener("input", function(event) {
  state.query = event.target.value.trim().toLowerCase();
  renderCards();
});
document.getElementById("titleButton").addEventListener("click", function() {
  document.getElementById("cardScroll").scrollTop = 0;
});
document.addEventListener("keydown", function(event) {
  if (event.key === "Escape") {
    closeArchiveMenu();
    closeFilters();
    if (state.member) closeModal();
  }
});

window.addEventListener("pageshow", function() {
  document.body.classList.remove("archive-opening");
  document.querySelectorAll(".is-opening").forEach(function(item) { item.classList.remove("is-opening"); });
});

fetch("/api/community/session", { credentials: "same-origin" })
  .then(function(response) { return response.json(); })
  .then(function(session) {
    if (!session.authenticated) { location.replace("/community"); return; }
    applyMemberSession(session);
  })
  .catch(function() { location.replace("/community"); });
