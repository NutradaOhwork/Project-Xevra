// Shared sample records and browser-only drafts for the Community UI mockup.
(function() {
  const storageKey = "rnc-character-mockup-v1";
  // Fields in the R:NC character document. Gallery presentation fields live separately.
  const template = {
    header: ["name", "era", "quote"],
    identity: ["nickname", "age", "gender", "nationality", "heightWeight", "race", "position"],
    stats: ["COR", "MNF", "RFX", "SCR", "DEF"],
    medium: ["mediumName", "mediumDescription", "abilityDescription", "limitations"],
    traits: ["likes", "dislikes", "personality"],
    history: ["history"],
    contact: ["playstyle", "status", "contact", "discord", "other"],
  };
  const sampleCharacters = [
    {
      id: 1, name: "Seren Vey", byname: "The Pale Witness", arcana: "SPIRIT", race: "The Awaken", rank: 6,
      era: "1170", owner: "@noir.keeper", art: "0%", detailImage: "/assets/seren-vey-fullbody-mockup.png", nickname: "Seren", age: "ไม่ปรากฏ", gender: "หญิง",
      nationality: "ไม่ปรากฏ", heightWeight: "168 ซม. / 52 กก.", position: "Researcher",
      quote: "ทุกความทรงจำมีเงาที่ไม่ยอมเลือนหาย", mediumName: "Lantern of Remembrance",
      mediumDescription: "ตะเกียงเก่าที่เก็บเศษเสี้ยวเสียงและภาพจากช่วงเวลาที่ถูกลืม",
      abilityDescription: "เธออ่านร่องรอยความทรงจำจากวัตถุและฉายภาพเหตุการณ์เก่าผ่านแสงของตะเกียง",
      limitations: "ภาพที่เห็นไม่สมบูรณ์ และการมองอดีตนานเกินไปทำให้ความทรงจำของเธอพร่าเลือน",
      likes: "หอจดหมายเหตุ กลิ่นกระดาษเก่า และคืนที่ฝนตก", dislikes: "การเผาหนังสือและคำสัญญาที่ถูกลืม",
      personality: "เงียบและช่างสังเกต เธอเลือกฟังก่อนพูด และมักจำรายละเอียดเล็ก ๆ ของผู้คนได้เสมอ",
      history: "Seren ปรากฏตัวพร้อมตะเกียงในหอจดหมายเหตุที่ถูกทิ้งร้าง ไม่มีใครรู้ว่าเธอเฝ้าสถานที่นั้นมานานเท่าไร ทุกคืนเธอจะจุดไฟเพื่อเก็บเรื่องราวของผู้ที่ไม่มีใครจดจำ",
      playstyle: "Support", status: "ตัวละครตัวอย่าง", contact: "ติดต่อเจ้าของตัวละคร", discord: "@noir.keeper",
      other: "ข้อมูลตัวละครนี้เป็นตัวอย่างสำหรับทดลองหน้าจอ", stats: { COR: 8, MNF: 3, RFX: 5, SCR: 5, DEF: 3 },
    },
    { id: 2, name: "Lucien Vale", byname: "The Archivist", arcana: "NATURAL", race: "Human", rank: 4, era: "1182", owner: "@inkandash", art: "25%" },
    { id: 3, name: "Mira Fern", byname: "The Wild Bloom", arcana: "PLANT", race: "The Mixed", position: "Intern", rank: 5, era: "1167", owner: "@wildroot", art: "50%" },
    { id: 4, name: "Astra Noctis", byname: "Moon's Heir", arcana: "STAR", race: "The Awaken", position: "Timekeeper", rank: 6, era: "1201", owner: "@noir.keeper", art: "75%" },
    { id: 5, name: "Rook Calder", byname: "The Wayfarer", arcana: "NATURAL", race: "Human", rank: 4, era: "1194", owner: "@copperfox", art: "100%" },
    { id: 6, name: "Evelyn Ash", byname: "The Violet Hour", arcana: "SPIRIT", race: "The Mixed", position: "Intern", rank: 5, era: "1140", owner: "@vesper", art: "0%", tint: "sepia(.18) hue-rotate(30deg)" },
    { id: 7, name: "Cassian Wren", byname: "The Last Scribe", arcana: "NATURAL", race: "Human", rank: 4, era: "1211", owner: "@clocktower", art: "25%", tint: "sepia(.12)" },
    { id: 8, name: "Sylva Marr", byname: "Green Oracle", arcana: "PLANT", race: "The Awaken", position: "Intern", rank: 5, era: "1176", owner: "@wildroot", art: "50%", tint: "hue-rotate(30deg)" },
    { id: 9, name: "Nyx Solenne", byname: "Starless Night", arcana: "STAR", race: "The Mixed", position: "Medic", rank: 6, era: "1208", owner: "@vesper", art: "75%", tint: "hue-rotate(35deg)" },
    { id: 10, name: "Dorian Pike", byname: "Copper Wind", arcana: "NATURAL", race: "Human", rank: 4, era: "1198", owner: "@copperfox", art: "100%", tint: "sepia(.3)" },
  ];

  function drafts() {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function rankFor(character) {
    if (character.race === "Human") return 4;
    if (character.position === "Intern") return 5;
    if (["Timekeeper", "Researcher", "Medic"].includes(character.position)) return 6;
    return null;
  }
  function withRank(character) {
    // Rank is derived only from the standard race/position rules; ignore legacy values.
    return { ...character, rank: rankFor(character) };
  }
  function getAll() { return [...drafts().map(withRank), ...sampleCharacters.map(withRank)]; }
  function getById(id) { return getAll().find(function(item) { return String(item.id) === String(id); }); }
  function getOwned() { return drafts().map(function(item) { return item.id; }); }
  function save(character) {
    const current = drafts();
    const id = character.id && String(character.id).startsWith("oc-") ? character.id : "oc-" + Date.now();
    const record = { ...character, id: id, owner: "@your.character", rank: rankFor(character) };
    const index = current.findIndex(function(item) { return item.id === id; });
    if (index < 0) current.unshift(record);
    else current[index] = record;
    localStorage.setItem(storageKey, JSON.stringify(current));
    return record;
  }

  window.RNCCharacterStore = { template, getAll, getById, getOwned, getRank: rankFor, save };
})();
