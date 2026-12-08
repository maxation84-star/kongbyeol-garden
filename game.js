(() => {
  "use strict";

  const STORAGE_KEY = "kongbyeol-garden-v1";
  const MAX_ELAPSED = 48 * 60 * 60;
  const REST_PER_SECOND = 0.22;
  const LEVEL_COST = 25;
  const CARES_PER_TICKET = 3;
  const FRAGMENTS_PER_RANK = 2;
  const MAX_RANK = 3;
  const XP_PER_RANK = 2;
  const MAX_SAVED_COUNT = 1_000_000;
  const STARTER_COMPANION = "sprout";
  const COMPANIONS = {
    sprout: { name: "정원 새싹", style: "수채화", art: "assets/kongbyeol.webp", rarity: "common", weight: 20 },
    gecko: { name: "픽셀 도마뱀", style: "픽셀 아트", art: "assets/pixel-gecko.webp", rarity: "common", weight: 17 },
    rabbit: { name: "종이접기 토끼", style: "종이 공예", art: "assets/origami-rabbit.webp", rarity: "common", weight: 17 },
    cloud: { name: "먹그림 구름령", style: "수묵화", art: "assets/ink-cloud.webp", rarity: "rare", weight: 14 },
    fox: { name: "사막여우", style: "채색 인형", art: "assets/desert-fox.webp", rarity: "rare", weight: 12 },
    frog: { name: "빗모자 개구리", style: "점토 공예", art: "assets/rain-frog.webp", rarity: "rare", weight: 10 },
    owl: { name: "태엽 부엉이", style: "목공 · 금속", art: "assets/clockwork-owl.webp", rarity: "epic", weight: 7 },
    dragon: { name: "밤빛 아기 용", style: "채색 조형", art: "assets/night-dragon.webp", rarity: "legendary", weight: 3 },
  };
  const COMPANION_IDS = Object.keys(COMPANIONS);
  const FIRST_DRAW = COMPANION_IDS.filter((id) => id !== STARTER_COMPANION);
  const RARITIES = {
    common: { label: "일반", revealMs: 630 },
    rare: { label: "희귀", revealMs: 780 },
    epic: { label: "특급", revealMs: 960 },
    legendary: { label: "전설", revealMs: 1150 },
  };
  const PERCENT = new Intl.NumberFormat("ko-KR", { style: "percent", maximumFractionDigits: 2 });
  const METERS = [
    { key: "fullness", label: "포만감", color: "#dd7293", rate: 0.0032, low: "배가 고파요. 먹이를 줄래요?" },
    { key: "mood", label: "기분", color: "#bd902b", rate: 0.0024, low: "같이 놀고 싶어요!" },
    { key: "clean", label: "청결", color: "#51a58f", rate: 0.0019, low: "이제 씻고 싶어요." },
    { key: "energy", label: "기운", color: "#9273ce", rate: 0.0026, low: "눈이 감겨요. 잠깐 잘래요." },
  ];
  const CARE = {
    feed: {
      meter: "fullness", value: 27, xp: 9, sparkle: "♡", log: "딸기 간식을 먹었어요.",
      reply: "냠! 딸기 맛이 좋아요.", full: "지금은 배가 불러요.",
    },
    play: {
      meter: "mood", value: 25, xp: 10, sparkle: "✦", log: "별잡기 놀이를 했어요.",
      reply: "반짝이는 별을 잡았어요!", full: "즐거움이 가득해요!",
    },
    wash: {
      meter: "clean", value: 30, xp: 9, sparkle: "◌", log: "거품 목욕을 했어요.",
      reply: "깨끗해졌어요. 보송보송!", full: "아직은 깨끗해요.",
    },
  };
  const ACTION_KEYS = { "1": "feed", "2": "play", "3": "wash", "4": "sleep" };
  const byId = (id) => document.getElementById(id);
  const within = (number, low, high) => Math.max(low, Math.min(high, number));
  const numberOr = (value, fallback, max) =>
    Number.isFinite(value) ? within(value, 0, max) : fallback;
  const safeName = (name) =>
    typeof name === "string" ? Array.from(name.trim()).slice(0, 12).join("") : "";

  function newPet(now) {
    return {
      name: "콩별이",
      meters: { fullness: 64, mood: 76, clean: 69, energy: 72 },
      xp: 0,
      count: 0,
      unlocked: [STARTER_COMPANION],
      companion: STARTER_COMPANION,
      tickets: 1,
      drawProgress: 0,
      training: Object.fromEntries(COMPANION_IDS.map((id) => [id, { fragments: 0, rank: 0 }])),
      sleeping: false,
      restFrom: null,
      sound: false,
      updatedAt: now,
      journal: [{ text: "콩별이가 정원에 도착했어요.", at: now }],
    };
  }

  function restore(raw, now) {
    const fallback = newPet(now);
    if (!raw || typeof raw !== "object") return fallback;
    const sleeping = raw.sleeping === true;
    const unlocked = [
      STARTER_COMPANION,
      ...COMPANION_IDS.filter((id) => id !== STARTER_COMPANION
        && Array.isArray(raw.unlocked) && raw.unlocked.includes(id)),
    ];
    const journal = Array.isArray(raw.journal)
      ? raw.journal
        .filter((entry) => entry && typeof entry.text === "string" && Number.isFinite(entry.at))
        .slice(0, 4)
        .map((entry) => ({ text: entry.text.slice(0, 150), at: within(entry.at, 0, now) }))
      : fallback.journal;
    return {
      ...fallback,
      name: safeName(raw.name) || fallback.name,
      meters: Object.fromEntries(METERS.map(({ key }) =>
        [key, numberOr(raw.meters?.[key], fallback.meters[key], 100)])),
      xp: Math.floor(numberOr(raw.xp, 0, 1_000_000)),
      count: Math.floor(numberOr(raw.count, 0, 1_000_000)),
      unlocked,
      companion: unlocked.includes(raw.companion) ? raw.companion : STARTER_COMPANION,
      tickets: Math.floor(numberOr(raw.tickets, fallback.tickets, MAX_SAVED_COUNT)),
      drawProgress: Math.floor(numberOr(raw.drawProgress, 0, CARES_PER_TICKET - 1)),
      training: Object.fromEntries(COMPANION_IDS.map((id) => {
        const saved = unlocked.includes(id) ? raw.training?.[id] : null;
        return [id, {
          fragments: Math.floor(numberOr(saved?.fragments, 0, MAX_SAVED_COUNT)),
          rank: Math.floor(numberOr(saved?.rank, 0, MAX_RANK)),
        }];
      })),
      sleeping,
      restFrom: sleeping ? numberOr(raw.restFrom, 72, 100) : null,
      sound: raw.sound === true,
      updatedAt: Number.isFinite(raw.updatedAt) ? within(raw.updatedAt, 0, now) : now,
      journal,
    };
  }

  let storageAvailable = true;
  let lastLoaded = null;
  try {
    lastLoaded = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch (error) {
    storageAvailable = error instanceof SyntaxError;
  }
  let pet = restore(lastLoaded, Date.now());

  const dom = {
    name: byId("pet-name"),
    mascot: byId("mascot-art"),
    species: byId("companion-species"),
    collection: byId("companion-list"),
    collectionCount: byId("collection-count"),
    tickets: byId("ticket-count"),
    drawProgress: byId("draw-progress"),
    drawButton: byId("draw-button"),
    drawDialog: byId("draw-dialog"),
    drawTitle: byId("draw-title"),
    drawRarity: byId("draw-rarity"),
    drawOpening: byId("draw-opening"),
    drawResult: byId("draw-result"),
    skipDraw: byId("skip-draw"),
    drawOdds: byId("draw-odds"),
    drawStyle: byId("draw-style"),
    drawNote: byId("draw-note"),
    keepDraw: byId("keep-draw"),
    rankTitle: byId("rank-title"),
    fragments: byId("fragment-count"),
    breakthrough: byId("breakthrough"),
    drawPortrait: byId("draw-portrait"),
    drawArt: byId("draw-art"),
    equipDraw: byId("equip-draw"),
    garden: byId("garden"),
    scene: byId("scene-status"),
    sceneLabel: byId("scene-label"),
    speech: byId("speech"),
    effect: byId("effect"),
    stats: byId("stats"),
    level: byId("level"),
    xp: byId("experience"),
    xpText: byId("xp-text"),
    stage: byId("stage"),
    count: byId("care-count"),
    journal: byId("journal"),
    actions: byId("actions"),
    sleepLabel: byId("sleep-label"),
    sleepIcon: byId("sleep-icon"),
    sound: byId("sound"),
    soundLabel: byId("sound-label"),
    dialog: byId("name-dialog"),
    nameForm: byId("name-form"),
    nameInput: byId("name-input"),
    storage: byId("storage-note"),
  };

  const companionCards = new Map();
  for (const [id, companion] of Object.entries(COMPANIONS)) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "companion-card";
    button.dataset.companion = id;
    button.dataset.rarity = companion.rarity;
    const portrait = document.createElement("span");
    portrait.className = "companion-portrait";
    const image = document.createElement("img");
    image.src = companion.art;
    image.alt = "";
    image.width = 72;
    image.height = 72;
    const label = document.createElement("strong");
    label.textContent = companion.name;
    const status = document.createElement("small");
    portrait.append(image);
    button.append(portrait, label, status);
    item.append(button);
    dom.collection.append(item);
    companionCards.set(id, { button, status });
  }

  const statElements = new Map();
  for (const { key, label, color } of METERS) {
    const container = document.createElement("div");
    container.className = "stat";
    container.style.setProperty("--meter", color);
    container.innerHTML = '<div class="stat-label"><label><span class="stat-dot" aria-hidden="true"></span>'
      + '<span></span></label><output></output></div><progress class="meter" max="100"></progress>';
    const meter = container.querySelector("progress");
    const name = container.querySelector("label");
    const reading = container.querySelector("output");
    meter.id = "meter-" + key;
    name.htmlFor = meter.id;
    name.lastElementChild.textContent = label;
    reading.setAttribute("aria-hidden", "true");
    dom.stats.append(container);
    statElements.set(key, { meter, reading });
  }

  function writeSave() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pet));
      storageAvailable = true;
    } catch {
      storageAvailable = false;
    }
  }

  function note(text, now) {
    pet.journal = [{ text, at: now }, ...pet.journal].slice(0, 4);
  }

  function finishRest(now, automatic) {
    const restored = pet.meters.energy - (pet.restFrom ?? pet.meters.energy);
    pet.sleeping = false;
    pet.restFrom = null;
    if (restored >= 10) pet.xp += 7;
    if (automatic) note("푹 자고 일어났어요.", now);
  }

  function advance(now) {
    let elapsed = within((now - pet.updatedAt) / 1000, 0, MAX_ELAPSED);
    if (pet.sleeping) {
      const restSeconds = Math.min(elapsed, (100 - pet.meters.energy) / REST_PER_SECOND);
      pet.meters.energy = within(pet.meters.energy + restSeconds * REST_PER_SECOND, 0, 100);
      pet.meters.fullness = within(pet.meters.fullness - restSeconds * 0.0014, 0, 100);
      elapsed -= restSeconds;
      if (pet.meters.energy >= 99.999) {
        pet.meters.energy = 100;
        finishRest(now - elapsed * 1000, true);
      }
    }
    if (!pet.sleeping && elapsed > 0) {
      for (const { key, rate } of METERS) {
        pet.meters[key] = within(pet.meters[key] - elapsed * rate, 0, 100);
      }
    }
    pet.updatedAt = now;
  }

  let feedback = "";
  let feedbackUntil = 0;
  let reactionTimer;
  let previousJournal = null;
  let tone;
  let oddsPool;
  let drawRevealTimer;
  let drawResult;

  function setText(element, value) {
    if (element.textContent !== value) element.textContent = value;
  }

  function growthName() {
    if (pet.xp >= 150) return "별빛 친구";
    if (pet.xp >= 75) return "정원 친구";
    if (pet.xp >= 25) return "어린 새싹";
    return "새싹";
  }

  function moodMessage() {
    if (pet.sleeping) return "새근새근… 기운을 채우고 있어요.";
    const lowest = METERS.reduce((a, b) => pet.meters[a.key] <= pet.meters[b.key] ? a : b);
    if (pet.meters[lowest.key] < 36) return lowest.low;
    if (pet.meters.mood >= 88) return "오늘 기분이 아주 좋아요!";
    return "오늘도 만나서 반가워!";
  }

  function currentDrawPool() {
    return pet.unlocked.length === 1 ? FIRST_DRAW : COMPANION_IDS;
  }

  function totalWeight(pool) {
    return pool.reduce((sum, id) => sum + COMPANIONS[id].weight, 0);
  }

  function chooseCompanion(pool) {
    let remaining = Math.random() * totalWeight(pool);
    for (const id of pool) {
      remaining -= COMPANIONS[id].weight;
      if (remaining < 0) return id;
    }
    return pool[pool.length - 1];
  }

  function renderOdds() {
    const pool = currentDrawPool();
    if (oddsPool === pool) return;
    oddsPool = pool;
    const total = totalWeight(pool);
    const rows = COMPANION_IDS.map((id) => {
      const companion = COMPANIONS[id];
      const row = document.createElement("tr");
      const name = document.createElement("th");
      name.scope = "row";
      name.textContent = companion.name;
      const rarity = document.createElement("td");
      rarity.textContent = RARITIES[companion.rarity].label;
      const chance = document.createElement("td");
      chance.textContent = pool.includes(id) ? PERCENT.format(companion.weight / total) : "0%";
      row.append(name, rarity, chance);
      return row;
    });
    dom.drawOdds.replaceChildren(...rows);
  }

  function renderCollection() {
    renderOdds();
    const companion = COMPANIONS[pet.companion];
    const training = pet.training[pet.companion];
    if (dom.mascot.getAttribute("src") !== companion.art) {
      dom.mascot.src = companion.art;
      dom.mascot.alt = companion.name;
    }
    dom.garden.dataset.companion = pet.companion;
    dom.garden.dataset.rank = String(training.rank);
    setText(dom.species, companion.name);
    setText(dom.collectionCount, pet.unlocked.length + " / " + COMPANION_IDS.length);
    setText(dom.tickets, "뽑기권 " + pet.tickets + "장");
    setText(dom.drawProgress, "먹이·놀이·목욕 " + pet.drawProgress + " / " + CARES_PER_TICKET + " · 뽑기권 1장");
    dom.drawButton.disabled = pet.tickets === 0;
    setText(dom.rankTitle, training.rank === 0 ? "돌파 전" : "돌파 " + training.rank + "단계");
    const maxRank = training.rank >= MAX_RANK;
    const fragments = "조각 " + training.fragments + (maxRank ? "개" : " / " + FRAGMENTS_PER_RANK);
    setText(dom.fragments, training.rank === 0
      ? fragments
      : fragments + " · 돌봄 XP +" + training.rank * XP_PER_RANK);
    setText(dom.breakthrough, maxRank ? "최대 돌파" : "돌파하기");
    dom.breakthrough.disabled = maxRank || training.fragments < FRAGMENTS_PER_RANK;

    for (const [id, { button, status }] of companionCards) {
      const unlocked = pet.unlocked.includes(id);
      const selected = pet.companion === id;
      button.disabled = !unlocked;
      button.setAttribute("aria-pressed", String(selected));
      setText(status, selected ? "함께 지내는 중" : unlocked ? "선택 가능" : "미발견");
    }
  }

  function render() {
    if (dom.drawDialog.open && !dom.drawOpening.hidden) return;
    setText(dom.name, pet.name);
    renderCollection();
    const level = Math.floor(pet.xp / LEVEL_COST) + 1;
    const current = pet.xp % LEVEL_COST;
    setText(dom.level, "Lv. " + level);
    setText(dom.stage, growthName());
    dom.xp.value = current;
    setText(dom.xpText, current + " / " + LEVEL_COST + " XP");
    setText(dom.count, "돌봄 " + pet.count + "회");

    for (const { key } of METERS) {
      const value = Math.round(pet.meters[key]);
      const { meter, reading } = statElements.get(key);
      meter.value = value;
      setText(reading, value + " / 100");
    }

    const active = pet.sleeping;
    dom.garden.classList.toggle("is-sleeping", active);
    setText(dom.scene.firstElementChild, active ? "☾" : "☀");
    setText(dom.sceneLabel, active ? "자고 있어요" : "깨어 있어요");
    setText(dom.sleepLabel, active ? "깨우기" : "재우기");
    setText(dom.sleepIcon, active ? "☀" : "☾");
    for (const button of dom.actions.querySelectorAll("[data-action]")) {
      button.setAttribute("aria-disabled", String(active && button.dataset.action !== "sleep"));
    }
    if (!dom.effect.classList.contains("pulse")) setText(dom.effect, active ? "zᶻ" : "");
    setText(dom.speech, Date.now() < feedbackUntil ? feedback : moodMessage());
    dom.sound.setAttribute("aria-pressed", String(pet.sound));
    setText(dom.soundLabel, pet.sound ? "소리 켬" : "소리 끔");
    dom.storage.hidden = !storageAvailable;

    if (previousJournal === pet.journal) return;
    previousJournal = pet.journal;
    const items = pet.journal.map((entry) => {
      const li = document.createElement("li");
      const summary = document.createElement("span");
      const time = document.createElement("time");
      const date = new Date(entry.at);
      summary.textContent = entry.text;
      time.dateTime = date.toISOString();
      time.textContent = date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
      li.append(summary, time);
      return li;
    });
    dom.journal.replaceChildren(...items);
  }

  function playTone(action) {
    if (!pet.sound) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      tone ||= new Audio();
      if (tone.state === "suspended") void tone.resume().catch(() => {});
      const notes = {
        feed: [523.25, 659.25, 783.99],
        play: [659.25, 880, 1046.5],
        wash: [587.33, 739.99, 880],
        sleep: [523.25, 392, 329.63],
        wake: [392, 523.25, 659.25],
        drawOpening: [293.66, 392, 493.88],
        draw: [392, 523.25, 698.46, 1046.5],
        drawRare: [523.25, 659.25, 783.99, 1046.5],
        drawLegendary: [392, 523.25, 659.25, 783.99, 1046.5, 1318.51],
        breakthrough: [523.25, 659.25, 783.99, 1046.5],
      };
      const start = tone.currentTime + 0.02;
      for (const [index, frequency] of (notes[action] || notes.feed).entries()) {
        const oscillator = tone.createOscillator();
        const gain = tone.createGain();
        const onset = start + index * 0.075;
        oscillator.frequency.value = frequency;
        oscillator.type = "sine";
        gain.gain.setValueAtTime(0.001, onset);
        gain.gain.exponentialRampToValueAtTime(0.075, onset + 0.028);
        gain.gain.exponentialRampToValueAtTime(0.001, onset + 0.18);
        oscillator.connect(gain).connect(tone.destination);
        oscillator.start(onset);
        oscillator.stop(onset + 0.19);
      }
    } catch {
      // Sound is optional on browsers without Web Audio.
    }
  }

  function respond(message, sparkle = "") {
    feedback = message;
    feedbackUntil = Date.now() + 4900;
    if (sparkle) {
      clearTimeout(reactionTimer);
      dom.garden.classList.remove("react");
      dom.effect.classList.remove("pulse");
      void dom.effect.offsetWidth;
      setText(dom.effect, sparkle);
      dom.effect.classList.add("pulse");
      dom.garden.classList.add("react");
      reactionTimer = setTimeout(() => {
        dom.garden.classList.remove("react");
        dom.effect.classList.remove("pulse");
        setText(dom.effect, pet.sleeping ? "zᶻ" : "");
      }, 680);
    }
    render();
  }

  function act(action) {
    const now = Date.now();
    advance(now);
    if (action === "sleep") {
      if (pet.sleeping) {
        finishRest(now, false);
        note("잠에서 깼어요.", now);
        writeSave();
        playTone("wake");
        respond("좋은 꿈을 꿨어요!", "✧");
        return;
      }
      if (pet.meters.energy >= 98) return respond("기운이 가득해서 잠이 오지 않아요.");
      pet.sleeping = true;
      pet.restFrom = pet.meters.energy;
      pet.count++;
      note("잠들었어요.", now);
      writeSave();
      playTone("sleep");
      respond("새근새근… 기운을 채우고 있어요.");
      return;
    }
    const care = CARE[action];
    if (!care) return;
    if (pet.sleeping) return respond("새근새근… 깨우면 다시 돌볼 수 있어요.");
    if (action === "play" && pet.meters.energy < 15) return respond("기운이 부족해요. 잠깐 잘래요?");
    if (pet.meters[care.meter] >= 98) return respond(care.full);
    pet.meters[care.meter] = within(pet.meters[care.meter] + care.value, 0, 100);
    if (action === "play") {
      pet.meters.energy = within(pet.meters.energy - 9, 0, 100);
      pet.meters.clean = within(pet.meters.clean - 4, 0, 100);
    }
    pet.xp += care.xp + pet.training[pet.companion].rank * XP_PER_RANK;
    pet.count++;
    if (pet.tickets < MAX_SAVED_COUNT) {
      pet.drawProgress++;
      if (pet.drawProgress === CARES_PER_TICKET) {
        pet.drawProgress = 0;
        pet.tickets++;
      }
    }
    note(care.log, now);
    writeSave();
    playTone(action);
    respond(care.reply, care.sparkle);
  }

  function equipCompanion(id) {
    if (!pet.unlocked.includes(id) || pet.companion === id) return;
    advance(Date.now());
    pet.companion = id;
    writeSave();
    respond("지금 함께 지내는 친구는 " + COMPANIONS[id].name + "!", "✧");
  }

  function revealCompanion() {
    if (!drawResult || !dom.drawDialog.open || dom.drawOpening.hidden) return;
    clearTimeout(drawRevealTimer);

    const { id, duplicate } = drawResult;
    const companion = COMPANIONS[id];
    dom.drawTitle.textContent = companion.name;
    dom.drawStyle.textContent = companion.style;
    dom.drawRarity.textContent = RARITIES[companion.rarity].label;
    dom.drawNote.textContent = duplicate
      ? "중복 등장 · " + companion.name + " 조각 +1"
      : "도감에 새 친구가 추가됐어요.";
    dom.keepDraw.textContent = duplicate ? "닫기" : "도감에만 담기";
    dom.equipDraw.hidden = id === pet.companion;
    dom.drawPortrait.dataset.companion = id;
    dom.drawArt.src = companion.art;
    dom.drawArt.alt = companion.name;
    dom.drawOpening.hidden = true;
    dom.drawResult.hidden = false;
    dom.keepDraw.focus({ preventScroll: true });
    render();
    const sound = companion.rarity === "legendary" ? "drawLegendary"
      : companion.rarity === "common" ? "draw" : "drawRare";
    playTone(sound);
  }

  dom.drawButton.addEventListener("click", () => {
    if (pet.tickets <= 0 || dom.drawDialog.open) return;
    const id = chooseCompanion(currentDrawPool());
    const companion = COMPANIONS[id];
    const now = Date.now();
    advance(now);
    const duplicate = pet.unlocked.includes(id);
    pet.tickets--;
    if (duplicate) {
      pet.training[id].fragments = Math.min(MAX_SAVED_COUNT, pet.training[id].fragments + 1);
      note(companion.name + " 조각을 얻었어요.", now);
    } else {
      pet.unlocked.push(id);
      note("도감에 " + companion.name + " 등록", now);
    }
    writeSave();

    drawResult = { id, duplicate };
    dom.drawDialog.dataset.rarity = companion.rarity;
    dom.drawTitle.textContent = "별씨앗을 여는 중";
    dom.drawStyle.textContent = "";
    dom.drawNote.textContent = "";
    dom.drawResult.hidden = true;
    dom.drawOpening.hidden = false;
    dom.drawDialog.showModal();

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      revealCompanion();
    } else {
      playTone("drawOpening");
      drawRevealTimer = setTimeout(revealCompanion, RARITIES[companion.rarity].revealMs);
    }
  });

  dom.skipDraw.addEventListener("click", revealCompanion);
  dom.equipDraw.addEventListener("click", () => {
    const id = drawResult?.id;
    dom.drawDialog.close();
    equipCompanion(id);
  });
  dom.keepDraw.addEventListener("click", () => dom.drawDialog.close());
  dom.drawDialog.addEventListener("close", () => {
    if (dom.drawDialog.open) return;
    clearTimeout(drawRevealTimer);
    render();
    if (!dom.drawButton.disabled) dom.drawButton.focus({ preventScroll: true });
    else companionCards.get(drawResult?.id)?.button.focus({ preventScroll: true });
    drawResult = null;
  });
  dom.breakthrough.addEventListener("click", () => {
    const training = pet.training[pet.companion];
    if (training.rank >= MAX_RANK || training.fragments < FRAGMENTS_PER_RANK) return;
    const now = Date.now();
    advance(now);
    training.fragments -= FRAGMENTS_PER_RANK;
    training.rank++;
    const message = COMPANIONS[pet.companion].name + " 돌파 " + training.rank + "단계 달성!";
    note(message, now);
    writeSave();
    playTone("breakthrough");
    respond(message, "✦");
  });
  dom.collection.addEventListener("click", (event) => {
    const choice = event.target.closest("button[data-companion]");
    if (choice) equipCompanion(choice.dataset.companion);
  });

  dom.actions.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (button) act(button.dataset.action);
  });

  document.addEventListener("keydown", (event) => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || dom.dialog.open || dom.drawDialog.open
      || (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]"))) return;
    const action = ACTION_KEYS[event.key];
    if (action) {
      event.preventDefault();
      act(action);
    }
  });

  dom.sound.addEventListener("click", () => {
    advance(Date.now());
    pet.sound = !pet.sound;
    writeSave();
    render();
    playTone("feed");
  });
  byId("rename").addEventListener("click", () => {
    dom.nameInput.value = pet.name;
    dom.nameInput.setCustomValidity("");
    dom.dialog.showModal();
    dom.nameInput.select();
  });
  byId("cancel-rename").addEventListener("click", () => dom.dialog.close());
  dom.nameInput.addEventListener("input", () => dom.nameInput.setCustomValidity(""));
  dom.nameForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = safeName(dom.nameInput.value);
    if (!name) {
      dom.nameInput.setCustomValidity("이름을 입력해 주세요.");
      dom.nameInput.reportValidity();
      return;
    }
    const now = Date.now();
    advance(now);
    pet.name = name;
    dom.dialog.close();
    note("친구의 이름이 " + name + "(으)로 바뀌었어요.", now);
    writeSave();
    respond("앞으로 " + name + "(이)라고 불러 주세요!", "♡");
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      pet = restore(JSON.parse(event.newValue), Date.now());
      advance(Date.now());
      render();
    } catch {
      // A damaged external save does not interrupt an open garden.
    }
  });
  window.addEventListener("pagehide", () => {
    advance(Date.now());
    writeSave();
  });

  advance(Date.now());
  writeSave();
  render();
  setInterval(() => {
    const wasSleeping = pet.sleeping;
    advance(Date.now());
    if (wasSleeping && !pet.sleeping) writeSave();
    render();
  }, 1000);
})();


