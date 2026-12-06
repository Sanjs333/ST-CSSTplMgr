$(() => {
  const STORAGE_KEY = "cssTemplateBox";
  const mainDoc = (() => {
    try {
      return window.parent.document;
    } catch (e) {
      return document;
    }
  })();

  function getSTContext() {
    if (window.SillyTavern && window.SillyTavern.extensionSettings) {
      return {
        settings: window.SillyTavern.extensionSettings,
        save: window.SillyTavern.saveSettingsDebounced,
      };
    }
    if (
      window.SillyTavern &&
      typeof window.SillyTavern.getContext === "function"
    ) {
      const ctx = window.SillyTavern.getContext();
      if (ctx.extensionSettings)
        return {
          settings: ctx.extensionSettings,
          save: ctx.saveSettingsDebounced,
        };
    }
    if (
      window.extension_settings &&
      typeof window.saveSettingsDebounced === "function"
    ) {
      return {
        settings: window.extension_settings,
        save: window.saveSettingsDebounced,
      };
    }
    return null;
  }

  function loadStore() {
    const ctx = getSTContext();
    if (
      ctx &&
      ctx.settings[STORAGE_KEY] &&
      typeof ctx.settings[STORAGE_KEY] === "object"
    ) {
      return JSON.parse(JSON.stringify(ctx.settings[STORAGE_KEY]));
    }
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch (e) {
      return {};
    }
  }

  function saveStore(store) {
    const ctx = getSTContext();
    if (ctx && ctx.save) {
      ctx.settings[STORAGE_KEY] = store;
      ctx.save();
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    }
  }
  function load() {
    const store = loadStore();
    if (Array.isArray(store.templates)) return store.templates;
    store.templates = [];
    saveStore(store);
    return [];
  }
  function save(list) {
    const s = loadStore();
    s.templates = list;
    saveStore(s);
  }
  function genId() {
    return (
      "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
    );
  }
  function loadGroupOrder() {
    const s = loadStore();
    if (Array.isArray(s.groupOrder)) return s.groupOrder.slice();
    try {
      const old = JSON.parse(localStorage.getItem("ctm:groupOrder") || "[]");
      localStorage.removeItem("ctm:groupOrder");
      if (Array.isArray(old) && old.length) {
        saveGroupOrder(old);
        return old.slice();
      }
    } catch (e) {}
    return [];
  }
  function saveGroupOrder(order) {
    const s = loadStore();
    s.groupOrder = order;
    saveStore(s);
  }
  function loadCollapsedGroups() {
    const s = loadStore();
    if (Array.isArray(s.collapsedGroups)) return new Set(s.collapsedGroups);
    try {
      const old = JSON.parse(
        localStorage.getItem("ctm:collapsedGroups") || "[]",
      );
      localStorage.removeItem("ctm:collapsedGroups");
      if (Array.isArray(old) && old.length) {
        const set = new Set(old);
        saveCollapsedGroups(set);
        return set;
      }
    } catch (e) {}
    return new Set();
  }
  function saveCollapsedGroups(set) {
    const s = loadStore();
    s.collapsedGroups = [...set];
    saveStore(s);
  }

  function getST() {
    if (
      window.SillyTavern &&
      typeof window.SillyTavern.callGenericPopup === "function"
    )
      return window.SillyTavern;
    if (
      window.SillyTavern &&
      typeof window.SillyTavern.getContext === "function"
    )
      return window.SillyTavern.getContext();
    try {
      const p = window.parent.SillyTavern;
      if (p && typeof p.callGenericPopup === "function") return p;
      if (p && typeof p.getContext === "function") return p.getContext();
    } catch (e) {}
    return null;
  }
  function confirmPopup(message) {
    const ST = getST();
    if (!ST || typeof ST.callGenericPopup !== "function")
      return Promise.resolve(confirm(message));
    return ST.callGenericPopup(
      message.replace(/\n/g, "<br>"),
      ST.POPUP_TYPE.CONFIRM,
      "",
      { okButton: "确定", cancelButton: "取消" },
    ).then((r) => r === ST.POPUP_RESULT.AFFIRMATIVE);
  }

  function notify(type, message) {
    const opt = { timeOut: 1000, extendedTimeOut: 1000 };
    try {
      if (typeof toastr !== "undefined" && toastr[type]) {
        toastr[type](message, "", opt);
        return;
      }
    } catch (e) {}
    try {
      const t = window.parent.toastr;
      if (t && t[type]) {
        t[type](message, "", opt);
        return;
      }
    } catch (e) {}
  }

  function getCurrentTheme() {
    return mainDoc.getElementById("themes")?.value || "";
  }
  function getAllThemes() {
    const sel = mainDoc.getElementById("themes");
    if (!sel) return [];
    return Array.from(sel.options)
      .map((o) => ({ value: o.value, label: o.text }))
      .filter((o) => o.value);
  }

  function getTA() {
    return mainDoc.getElementById("customCSS");
  }
  function applyCSS(val) {
    const ta = getTA();
    if (!ta) return;
    ta.value = val;
    _bakedIdsCache = null;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function saveTheme() {
    const btn = mainDoc.getElementById("ui-preset-update-button");
    if (btn) {
      btn.click();
      return true;
    }
    notify("warning", "没找到主题保存按钮，填充未能写入主题文件");
    return false;
  }
  function esc(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  function markName(tpl) {
    return (
      String(tpl.name || "")
        .replace(/[\r\n]/g, " ")
        .replace(/\/\*|\*\//g, "")
        .trim() || tpl.id
    );
  }
  function bStart(tpl) {
    return "/* === " + markName(tpl) + " [" + tpl.id + "] === */";
  }
  function bEnd(tpl) {
    return "/* === /" + markName(tpl) + " [" + tpl.id + "] === */";
  }
  function buildBlock(tpl) {
    return (
      "\n\n" +
      bStart(tpl) +
      "\n" +
      String(tpl.css || "").replace(/^\s*\n+|\s+$/g, "") +
      "\n" +
      bEnd(tpl)
    );
  }
  function appendBlock(css, tpl) {
    return String(css).replace(/\s+$/, "") + buildBlock(tpl);
  }
  function stripById(css, id) {
    const e = esc(id);
    const s = "/\\* === [^\\n]*\\[" + e + "\\] === \\*/";
    const en = "/\\* === /[^\\n]*\\[" + e + "\\] === \\*/";
    return css.replace(new RegExp("\\s*" + s + "[\\s\\S]*?" + en, "g"), "");
  }
  function hasBlock(tpl) {
    const ta = getTA();
    if (!ta) return false;
    return new RegExp(
      "/\\* === [^\\n]*\\[" + esc(tpl.id) + "\\] === \\*/",
    ).test(ta.value);
  }

  function ctmNormCss(s) {
    return String(s)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\s+/g, " ")
      .trim();
  }
  function ctmParseRules(css) {
    const rules = {};
    let cleaned = String(css).replace(/\/\*[\s\S]*?\*\//g, "");
    let prev;
    do {
      prev = cleaned;
      cleaned = cleaned.replace(
        /@[a-z-]+[^{;]*\{(?:[^{}]|\{[^{}]*\})*\}/gi,
        "",
      );
    } while (cleaned !== prev);
    cleaned.replace(/([^{}]+)\{([^{}]*)\}/g, (_, sel, body) => {
      const s = sel.replace(/\s+/g, " ").trim();
      if (!s) return "";
      if (!rules[s]) rules[s] = new Set();
      body.split(";").forEach((d) => {
        const t = d
          .replace(/\s+/g, " ")
          .trim()
          .replace(/\s*:\s*/, ":");
        if (t) rules[s].add(t);
      });
      return "";
    });
    return rules;
  }
  function ctmThemeCoversTpl(themeRules, tplCss) {
    const tplRules = ctmParseRules(tplCss);
    const sels = Object.keys(tplRules);
    if (!sels.length) return false;
    for (const sel of sels) {
      const themeDecls = themeRules[sel];
      if (!themeDecls) return false;
      for (const d of tplRules[sel]) if (!themeDecls.has(d)) return false;
    }
    return true;
  }
  function getBakedTemplateIds() {
    if (_bakedIdsCache) return _bakedIdsCache;
    const baked = new Set();
    const ta = getTA();
    if (!ta) return baked;
    const list = load();
    let raw = ta.value;
    list.forEach((t) => {
      raw = stripById(raw, t.id);
    });
    const normRaw = ctmNormCss(raw);
    if (!normRaw) {
      _bakedIdsCache = baked;
      return baked;
    }
    const themeRules = ctmParseRules(raw);
    list.forEach((t) => {
      const normTpl = ctmNormCss(t.css);
      if (normTpl.length >= 12 && normRaw.includes(normTpl)) {
        baked.add(t.id);
        return;
      }
      if (/@[a-z-]+\s*[^{;]*\{/i.test(t.css)) return;
      if (ctmThemeCoversTpl(themeRules, t.css)) baked.add(t.id);
    });
    _bakedIdsCache = baked;
    return baked;
  }

  function ctmBlockRanges(css) {
    const ranges = [];
    const re =
      /\/\* === [^\n]*\[([^\]\n]+)\] === \*\/[\s\S]*?\/\* === \/[^\n]*\[\1\] === \*\//g;
    let m;
    while ((m = re.exec(css))) ranges.push([m.index, m.index + m[0].length]);
    return ranges;
  }
  function ctmLooseRegex(css) {
    const tokens = String(css).trim().split(/\s+/);
    if (!tokens.length || tokens.length > 600) return null;
    return new RegExp(tokens.map(esc).join("\\s+"), "g");
  }
  function syncBakedCss(oldCss, newCss) {
    const ta = getTA();
    if (!ta) return false;
    const oldTrim = String(oldCss || "").trim();
    const newTrim = String(newCss || "").trim();
    if (!oldTrim || oldTrim === newTrim) return false;
    const full = ta.value;
    let raw = full;
    load().forEach((t) => {
      raw = stripById(raw, t.id);
    });
    let re = null;
    const probe = ctmLooseRegex(oldTrim);
    if (probe && probe.test(raw)) re = ctmLooseRegex(oldTrim);
    if (!re && raw.indexOf(oldTrim) >= 0) re = new RegExp(esc(oldTrim), "g");
    if (!re) return false;
    const ranges = ctmBlockRanges(full);
    const inBlock = (i) => ranges.some(([s, e]) => i >= s && i < e);
    let out = "",
      last = 0,
      hit = false,
      m;
    re.lastIndex = 0;
    while ((m = re.exec(full))) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      if (!inBlock(m.index)) {
        out += full.slice(last, m.index) + newTrim;
        last = m.index + m[0].length;
        hit = true;
      }
    }
    if (!hit) return false;
    out += full.slice(last);
    applyCSS(out);
    return true;
  }
  function shouldApply(tpl) {
    if (!tpl.enabled) return false;
    const b = tpl.themeBindings;
    if (!b || b.length === 0) return true;
    return b.includes(getCurrentTheme());
  }

  function isDormant(tpl) {
    const b = tpl.themeBindings;
    return !!(
      tpl.enabled &&
      b &&
      b.length > 0 &&
      !b.includes(getCurrentTheme()) &&
      !getBakedTemplateIds().has(tpl.id)
    );
  }

  function disableTpl(tpl) {
    const ta = getTA();
    if (ta) applyCSS(stripById(ta.value, tpl.id));
  }
  function applyTplState(tpl) {
    const ta = getTA();
    if (!ta) return;
    let css = stripById(ta.value, tpl.id);
    _bakedIdsCache = null;
    if (shouldApply(tpl) && !getBakedTemplateIds().has(tpl.id))
      css = appendBlock(css, tpl);
    applyCSS(css);
  }

  function setEnabled(id, on) {
    const list = load();
    const t = list.find((x) => x.id === id);
    if (!t) return;
    t.enabled = on;
    save(list);
    applyTplState(t);
  }
  function setGroupEnabled(gName, on) {
    const list = load();
    list.forEach((t) => {
      if (t.group === gName) t.enabled = on;
    });
    save(list);
    refreshAllEnabled();
    render();
  }

  function fillTpl(id) {
    const list = load();
    const tpl = list.find((x) => x.id === id);
    if (!tpl) return false;
    const ta = getTA();
    if (!ta) return false;
    _bakedIdsCache = null;
    if (getBakedTemplateIds().has(tpl.id)) {
      notify("info", "「" + tpl.name + "」的内容已经在当前主题里了");
      if (tpl.enabled) {
        tpl.enabled = false;
        save(list);
        applyTplState(tpl);
      }
      render();
      return false;
    }
    const origCss = ta.value;
    let clean = ta.value;
    list.forEach((t) => {
      clean = stripById(clean, t.id);
    });
    const baked =
      (clean.trim() ? clean.replace(/\s*$/, "") + "\n\n" : "") +
      String(tpl.css || "").trim();
    applyCSS(baked);
    if (!saveTheme()) {
      applyCSS(origCss);
      return false;
    }
    tpl.enabled = false;
    save(list);
    let restored = baked;
    list.forEach((t) => {
      if (
        t.id !== tpl.id &&
        shouldApply(t) &&
        !restored.includes("[" + t.id + "] ===")
      )
        restored = appendBlock(restored, t);
    });
    if (restored !== baked) applyCSS(restored);
    render();
    return true;
  }

  function duplicateTpl(id) {
    const list = load();
    const idx = list.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const src = list[idx];
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = genId();
    copy.name = (src.name || "未命名") + " 副本";
    copy.enabled = false;
    list.splice(idx + 1, 0, copy);
    save(list);
    render();
  }

  function fillGroup(gName) {
    const list = load();
    const gtpls = list.filter((t) => t.group === gName);
    if (!gtpls.length) return false;
    const ta = getTA();
    if (!ta) return false;
    _bakedIdsCache = null;
    const bakedIds = getBakedTemplateIds();
    const pending = gtpls.filter((t) => !bakedIds.has(t.id));
    if (!pending.length) {
      notify("info", "分组「" + gName + "」的内容已经在当前主题里了");
      let anyOn = false;
      gtpls.forEach((t) => {
        if (t.enabled) {
          t.enabled = false;
          anyOn = true;
        }
      });
      if (anyOn) {
        save(list);
        refreshAllEnabled();
      }
      render();
      return false;
    }
    const origCss = ta.value;
    let clean = ta.value;
    list.forEach((t) => {
      clean = stripById(clean, t.id);
    });
    const combined = pending
      .map((t) => String(t.css || "").trim())
      .filter(Boolean)
      .join("\n\n");
    const baked =
      (clean.trim() ? clean.replace(/\s*$/, "") + "\n\n" : "") + combined;
    applyCSS(baked);
    if (!saveTheme()) {
      applyCSS(origCss);
      return false;
    }
    const groupIds = gtpls.map((t) => t.id);
    gtpls.forEach((t) => {
      t.enabled = false;
    });
    save(list);
    let restored = baked;
    list.forEach((t) => {
      if (
        !groupIds.includes(t.id) &&
        shouldApply(t) &&
        !restored.includes("[" + t.id + "] ===")
      )
        restored = appendBlock(restored, t);
    });
    if (restored !== baked) applyCSS(restored);
    render();
    return true;
  }

  function reapplyEnabled() {
    const list = load();
    const ta = getTA();
    if (!ta) return;
    const baked = getBakedTemplateIds();
    let css = ta.value;
    let changed = false;
    list.forEach((tpl) => {
      if (
        shouldApply(tpl) &&
        !baked.has(tpl.id) &&
        !css.includes("[" + tpl.id + "] ===")
      ) {
        css = appendBlock(css, tpl);
        changed = true;
      }
    });
    if (changed) applyCSS(css);
    updateStatus();
  }
  function refreshAllEnabled() {
    const list = load();
    const ta = getTA();
    if (!ta) return;
    const baked = getBakedTemplateIds();
    let css = ta.value;
    let changed = false;
    list.forEach((tpl) => {
      const want = shouldApply(tpl) && !baked.has(tpl.id),
        has = css.includes("[" + tpl.id + "] ===");
      if (want && !has) {
        css = appendBlock(css, tpl);
        changed = true;
      } else if (!want && has) {
        css = stripById(css, tpl.id);
        changed = true;
      }
    });
    if (changed) applyCSS(css);
    updateStatus();
  }
  function clearAllBlocks(alsoDisable) {
    const ta = getTA();
    if (!ta) return;
    const list = load();
    let css = ta.value;
    list.forEach((t) => {
      css = stripById(css, t.id);
    });
    if (alsoDisable) {
      list.forEach((t) => {
        t.enabled = false;
      });
      save(list);
    }
    if (css !== ta.value) applyCSS(css);
  }

  let _jszip = null;
  async function getJSZip() {
    if (_jszip) return _jszip;
    if (window.parent.JSZip) {
      _jszip = window.parent.JSZip;
      return _jszip;
    }
    await import(window.parent.location.origin + "/lib/jszip.min.js");
    _jszip = window.JSZip || window.parent.JSZip;
    return _jszip;
  }
  async function extractDocxText(buf) {
    const JSZip = await getJSZip();
    if (!JSZip) throw new Error("JSZip 不可用");
    const zip = await new JSZip().loadAsync(buf);
    const xmlFile = zip.file("word/document.xml");
    if (!xmlFile) throw new Error("无效的 DOCX 文件");
    const xml = await xmlFile.async("string");
    return xml
      .replace(/<w:br[^>]*\/>/g, "\n")
      .replace(/<w:tab[^>]*\/>/g, "\t")
      .replace(/<\/w:p>/g, "\n")
      .replace(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#10;/g, "\n")
      .replace(/&#9;/g, "\t")
      .replace(/&amp;/g, "&")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  async function askImportConflict(count) {
    const ST = getST();
    const msg = "发现 " + count + " 个模板与现有 id 重复。<br><br>要如何处理？";
    if (!ST || typeof ST.callGenericPopup !== "function") {
      return confirm(
        "发现 " + count + " 个重复模板。\n\n确定=覆盖旧的，取消=保留两份",
      )
        ? "overwrite"
        : "keepboth";
    }
    const r = await ST.callGenericPopup(msg, ST.POPUP_TYPE.TEXT, "", {
      okButton: "覆盖旧的",
      cancelButton: "取消导入",
      customButtons: [{ text: "保留两份", result: 3 }],
    });
    if (r === ST.POPUP_RESULT.AFFIRMATIVE) return "overwrite";
    if (r === 3) return "keepboth";
    return "cancel";
  }
  async function handleImportFile(file) {
    if (file.name.toLowerCase().endsWith(".json")) {
      try {
        const parsed = JSON.parse(await file.text());
        if (!Array.isArray(parsed)) throw new Error("无效的 JSON 数组结构");
        const valid = parsed.filter(
          (p) =>
            p &&
            typeof p === "object" &&
            typeof p.id === "string" &&
            p.id.trim() &&
            typeof p.css === "string",
        );
        const skipped = parsed.length - valid.length;
        if (!valid.length) {
          notify("error", "导入失败：没找到有效的模板数据");
          return;
        }
        const list = load();
        const existingIds = new Set(list.map((x) => x.id));
        const conflictCount = valid.filter((p) => existingIds.has(p.id)).length;
        let mode = "overwrite";
        if (conflictCount > 0) {
          mode = await askImportConflict(conflictCount);
          if (mode === "cancel") return;
        }
        let added = 0,
          overwritten = 0,
          duplicated = 0;
        valid.forEach((p) => {
          if (typeof p.name !== "string" || !p.name.trim()) p.name = "未命名";
          if (!Array.isArray(p.themeBindings)) p.themeBindings = [];
          p.enabled = !!p.enabled;
          const idx = list.findIndex((x) => x.id === p.id);
          if (idx >= 0) {
            if (mode === "overwrite") {
              disableTpl(list[idx]);
              list[idx] = p;
              overwritten++;
            } else {
              p.id = genId();
              p.name = p.name + " (导入)";
              list.push(p);
              duplicated++;
            }
          } else {
            list.push(p);
            added++;
          }
        });
        save(list);
        refreshAllEnabled();
        render();
        const parts = [];
        if (added) parts.push("新增 " + added);
        if (overwritten) parts.push("覆盖 " + overwritten);
        if (duplicated) parts.push("保留两份 " + duplicated);
        if (skipped > 0) parts.push("跳过 " + skipped);
        if (skipped > 0 || duplicated > 0)
          notify("warning", "导入完成：" + parts.join("，"));
        return;
      } catch (e) {
        notify("error", "导入 JSON 备份失败: " + e.message);
        return;
      }
    }
    const name = file.name.replace(/\.[^.]+$/, "");
    let css;
    try {
      css = file.name.toLowerCase().endsWith(".docx")
        ? await extractDocxText(await file.arrayBuffer())
        : await file.text();
    } catch (err) {
      notify("error", "导入失败：" + err.message);
      return;
    }
    if (editingId !== null) {
      const ok = await confirmPopup(
        "当前正在编辑模板，未保存的内容会被丢弃。继续导入并新建模板？",
      );
      if (!ok) return;
    }
    editingId = "__new__";
    render();
    const ne = mainDoc.getElementById("ctm-edit-name");
    const ce = mainDoc.getElementById("ctm-edit-css");
    if (ne) ne.value = name;
    if (ce) ce.value = css;
  }
  function triggerImport() {
    const input = mainDoc.createElement("input");
    input.type = "file";
    input.accept = ".txt,.docx,.json";
    input.style.display = "none";
    const cleanup = () => {
      input.remove();
    };
    input.addEventListener("change", async () => {
      const f = input.files?.[0];
      cleanup();
      if (f) await handleImportFile(f);
    });
    window.addEventListener(
      "focus",
      () => {
        setTimeout(() => {
          if (!input.files?.length) cleanup();
        }, 300);
      },
      { once: true },
    );
    mainDoc.body.appendChild(input);
    input.click();
  }
  function triggerExport(customList = null) {
    const list = customList || load();
    const blob = new Blob([JSON.stringify(list, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = mainDoc.createElement("a");
    a.href = url;
    a.download = "ctm_backup_" + Date.now() + ".json";
    mainDoc.body.appendChild(a);
    a.click();
    mainDoc.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function mk(tag, o = {}) {
    const el = mainDoc.createElement(tag);
    if (o.id) el.id = o.id;
    if (o.cls) el.className = o.cls;
    if (o.title) el.title = o.title;
    if (o.text) el.textContent = o.text;
    if (o.html) el.innerHTML = o.html;
    if (o.style) el.style.cssText = o.style;
    if (o.attr)
      Object.entries(o.attr).forEach(([k, v]) => el.setAttribute(k, v));
    if (o.on)
      Object.entries(o.on).forEach(([ev, fn]) => el.addEventListener(ev, fn));
    return el;
  }
  function groupTemplates(templates) {
    const groups = new Map();
    const ungrouped = [];
    for (const tpl of templates) {
      if (tpl.group) {
        if (!groups.has(tpl.group)) groups.set(tpl.group, []);
        groups.get(tpl.group).push(tpl);
      } else ungrouped.push(tpl);
    }
    return { ungrouped, groups };
  }
  function reorderTemplate(draggedId, targetId, after) {
    if (!draggedId || draggedId === targetId) return;
    const list = load();
    const fromIdx = list.findIndex((x) => x.id === draggedId);
    if (fromIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    const toIdx = list.findIndex((x) => x.id === targetId);
    if (toIdx < 0) {
      list.splice(fromIdx, 0, moved);
      return;
    }
    moved.group = list[toIdx]?.group;
    if (!moved.group) delete moved.group;
    list.splice(after ? toIdx + 1 : toIdx, 0, moved);
    save(list);
    render();
  }
  function reorderGroup(fromG, toG, after) {
    if (!fromG || fromG === toG) return;
    let order = loadGroupOrder();
    const fromIdx = order.indexOf(fromG);
    const toIdx = order.indexOf(toG);
    if (fromIdx < 0 || toIdx < 0) return;
    order.splice(fromIdx, 1);
    const newToIdx = order.indexOf(toG);
    order.splice(after ? newToIdx + 1 : newToIdx, 0, fromG);
    saveGroupOrder(order);
    render();
  }
  function dropIntoGroup(draggedId, gName) {
    const list = load();
    const fromIdx = list.findIndex((x) => x.id === draggedId);
    if (fromIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    moved.group = gName;
    let insertIdx = list.length;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].group === gName) {
        insertIdx = i + 1;
        break;
      }
    }
    list.splice(insertIdx, 0, moved);
    save(list);
    render();
  }
  function dropAboveGroup(draggedId, gName) {
    const list = load();
    const fromIdx = list.findIndex((x) => x.id === draggedId);
    if (fromIdx < 0) return;
    const order = loadGroupOrder();
    const gi = order.indexOf(gName);
    const prevGroup = gi > 0 ? order[gi - 1] : null;
    const [moved] = list.splice(fromIdx, 1);
    if (prevGroup) {
      moved.group = prevGroup;
      let insertIdx = list.length;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].group === prevGroup) {
          insertIdx = i + 1;
          break;
        }
      }
      list.splice(insertIdx, 0, moved);
    } else {
      delete moved.group;
      let insertIdx = 0;
      for (let i = 0; i < list.length; i++) {
        if (!list[i].group) insertIdx = i + 1;
        else break;
      }
      list.splice(insertIdx, 0, moved);
    }
    save(list);
    render();
  }
  function ungroupTemplate(id) {
    const list = load();
    const idx = list.findIndex((x) => x.id === id);
    if (idx < 0 || !list[idx].group) return;
    const [moved] = list.splice(idx, 1);
    delete moved.group;
    let insertIdx = 0;
    for (let i = 0; i < list.length; i++) {
      if (!list[i].group) insertIdx = i + 1;
      else break;
    }
    list.splice(insertIdx, 0, moved);
    save(list);
    render();
  }
  let _touchDrag = null;
  function initTouchDrag() {
    const listEl = mainDoc.getElementById("ctm-list");
    if (!listEl || listEl._ctmTouchBound) return;
    listEl._ctmTouchBound = true;
    const clearOver = () =>
      listEl
        .querySelectorAll(
          ".ctm-dragover, .ctm-dragover-top, .ctm-dragover-bottom",
        )
        .forEach((el) =>
          el.classList.remove(
            "ctm-dragover",
            "ctm-dragover-top",
            "ctm-dragover-bottom",
          ),
        );
    listEl.addEventListener(
      "touchstart",
      (e) => {
        if (batchMode) return;
        const handle = e.target.closest(".ctm-drag-handle");
        if (!handle) return;
        const header = handle.closest(".ctm-group-header");
        const item = handle.closest(".ctm-item");
        if (header)
          _touchDrag = {
            type: "group",
            from: header.dataset.group,
            el: header,
          };
        else if (item)
          _touchDrag = { type: "item", from: item.dataset.id, el: item };
        else return;
        _touchDrag.el.classList.add("ctm-dragging");
        if (_touchDrag.type === "item")
          listEl.classList.add("ctm-dragging-item");
        _touchDrag.el.draggable = false;
        e.preventDefault();
      },
      { passive: false },
    );
    listEl.addEventListener(
      "touchmove",
      (e) => {
        if (!_touchDrag) return;
        e.preventDefault();
        const t = e.touches[0];
        const under = mainDoc.elementFromPoint(t.clientX, t.clientY);
        clearOver();
        if (!under) return;
        if (_touchDrag.type === "group") {
          const h =
            under.closest(".ctm-group-header") ||
            (under.closest(".ctm-group")
              ? under.closest(".ctm-group").querySelector(".ctm-group-header")
              : null);
          if (h && h.dataset.group && h.dataset.group !== _touchDrag.from) {
            const rect = h.getBoundingClientRect();
            const after = t.clientY - rect.top > rect.height / 2;
            h.classList.add(after ? "ctm-dragover-bottom" : "ctm-dragover-top");
            _touchDrag.overG = h.dataset.group;
            _touchDrag.after = after;
          } else {
            _touchDrag.overG = null;
          }
        } else {
          const overZone = under.closest(".ctm-ungroup-zone");
          const overHeader = under.closest(".ctm-group-header");
          const overItem = under.closest(".ctm-item");
          if (overZone) overZone.classList.add("ctm-dragover");
          else if (overHeader) {
            const rect = overHeader.getBoundingClientRect();
            const after = t.clientY - rect.top > rect.height / 2;
            overHeader.classList.add(
              after ? "ctm-dragover" : "ctm-dragover-top",
            );
          } else if (overItem) {
            const rect = overItem.getBoundingClientRect();
            const after = t.clientY - rect.top > rect.height / 2;
            overItem.classList.add(
              after ? "ctm-dragover-bottom" : "ctm-dragover",
            );
          }
        }
      },
      { passive: false },
    );
    listEl.addEventListener("touchend", (e) => {
      if (!_touchDrag) return;
      const t = e.changedTouches[0];
      const under = mainDoc.elementFromPoint(t.clientX, t.clientY);
      const dd = _touchDrag;
      _touchDrag = null;
      dd.el.classList.remove("ctm-dragging");
      dd.el.draggable = true;
      clearOver();
      listEl.classList.remove("ctm-dragging-item");
      if (!under) return;
      const overHeader = under.closest(".ctm-group-header");
      const overItem = under.closest(".ctm-item");
      if (dd.type === "group") {
        if (dd.overG) reorderGroup(dd.from, dd.overG, dd.after);
      } else {
        const overZone = under.closest(".ctm-ungroup-zone");
        if (overZone) ungroupTemplate(dd.from);
        else if (overHeader && overHeader.dataset.group) {
          const rect = overHeader.getBoundingClientRect();
          const after = t.clientY - rect.top > rect.height / 2;
          if (after) dropIntoGroup(dd.from, overHeader.dataset.group);
          else dropAboveGroup(dd.from, overHeader.dataset.group);
        } else if (overItem && overItem.dataset.id) {
          const rect = overItem.getBoundingClientRect();
          const after = t.clientY - rect.top > rect.height / 2;
          reorderTemplate(dd.from, overItem.dataset.id, after);
        }
      }
    });
    listEl.addEventListener("touchcancel", () => {
      if (!_touchDrag) return;
      _touchDrag.el.classList.remove("ctm-dragging");
      _touchDrag.el.draggable = true;
      clearOver();
      listEl.classList.remove("ctm-dragging-item");
      _touchDrag = null;
    });
  }

  function showGroupPrompt(initial, cb) {
    const ST = getST();
    const allGroups = [
      ...new Set(
        load()
          .map((t) => t.group)
          .filter(Boolean),
      ),
    ];
    const wrap = mk("div", {
      style: "display:flex;flex-direction:column;gap:10px;text-align:left;",
    });
    wrap.appendChild(
      mk("h4", {
        text: "设置分组",
        style: "margin:0 0 2px 0;text-align:center;",
      }),
    );
    wrap.appendChild(
      mk("div", {
        cls: "ctm-modal-desc",
        text: "给模板起一个分组名；留空表示不分组。可以点下方已有分组快速填入，再点一次取消。",
      }),
    );
    const input = mk("input", {
      cls: "text_pole",
      attr: { placeholder: "分组名称" },
      style: "margin:0;box-sizing:border-box;",
    });
    input.value = initial || "";
    wrap.appendChild(input);
    if (allGroups.length) {
      wrap.appendChild(
        mk("div", {
          text: "已有分组",
          style: "font-size:.78em;opacity:.55;margin-bottom:-4px;",
        }),
      );
      const chips = mk("div", { cls: "ctm-chips" });
      function paint() {
        const cur = input.value.trim();
        chips
          .querySelectorAll(".ctm-chip")
          .forEach((c) =>
            c.classList.toggle("ctm-chip-active", c.dataset.g === cur),
          );
      }
      allGroups.forEach((g) => {
        const chip = mk("div", { cls: "ctm-chip", attr: { "data-g": g } });
        chip.appendChild(mk("i", { cls: "fa-solid fa-folder" }));
        chip.appendChild(mk("span", { text: g }));
        chip.addEventListener("click", (e) => {
          e.stopPropagation();
          input.value = input.value.trim() === g ? "" : g;
          paint();
        });
        chips.appendChild(chip);
      });
      input.addEventListener("input", paint);
      wrap.appendChild(chips);
      paint();
    }
    if (!ST || typeof ST.callGenericPopup !== "function") {
      notify("warning", "弹窗不可用，无法设置分组");
      return;
    }
    ST.callGenericPopup(wrap, ST.POPUP_TYPE.CONFIRM, "", {
      okButton: "确定",
      cancelButton: "取消",
    }).then((result) => {
      if (result === ST.POPUP_RESULT.AFFIRMATIVE) cb(input.value.trim());
    });
  }

  function showBindPrompt(id) {
    const ST = getST();
    const list = load();
    const tpl = list.find((x) => x.id === id);
    if (!tpl) return;
    const themes = getAllThemes();
    const curTheme = getCurrentTheme();
    const cur = tpl.themeBindings || [];
    const wrap = mk("div", {
      style: "display:flex;flex-direction:column;gap:12px;text-align:left;",
    });
    wrap.appendChild(
      mk("h4", { text: "绑定主题", style: "margin:0;text-align:center;" }),
    );
    wrap.appendChild(
      mk("div", {
        cls: "ctm-modal-desc",
        text: "勾选后此模板只在选中的主题下生效；一个都不勾＝全局生效。",
      }),
    );

    const bindCurBtn = mk("div", { cls: "menu_button ctm-modal-fullbtn" });
    const search = mk("input", {
      cls: "text_pole",
      attr: { type: "text", placeholder: "搜索主题..." },
      style: "margin:0;",
    });
    const bindListEl = mk("div", { cls: "ctm-bind-list" });

    function findCb(val) {
      return (
        Array.from(bindListEl.querySelectorAll("input[type=checkbox]")).find(
          (cb) => cb.value === val,
        ) || null
      );
    }
    function updateBindCurBtn() {
      const cb = findCb(curTheme);
      const bound = !!(cb && cb.checked);
      bindCurBtn.textContent = "";
      if (!curTheme) {
        bindCurBtn.appendChild(
          mk("i", { cls: "fa-solid fa-triangle-exclamation" }),
        );
        bindCurBtn.append(" 当前未选择主题");
      } else {
        bindCurBtn.appendChild(
          mk("i", {
            cls: bound ? "fa-solid fa-circle-check" : "fa-solid fa-thumbtack",
          }),
        );
        bindCurBtn.append(
          " " + (bound ? "已绑定当前主题：" : "绑定到当前主题："),
        );
        bindCurBtn.appendChild(mk("span", { text: curTheme }));
      }
      bindCurBtn.style.opacity = curTheme ? "1" : "0.5";
      bindCurBtn.classList.toggle("ctm-baked", bound);
    }
    bindCurBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!curTheme) return;
      const cb = findCb(curTheme);
      if (cb) {
        cb.checked = !cb.checked;
        updateBindCurBtn();
      }
    });

    if (!themes.length) {
      bindListEl.appendChild(
        mk("span", {
          text: "未检测到美化主题",
          style: "font-size:.85em;opacity:.6",
        }),
      );
    } else {
      const makeThemeLabel = (th) => {
        const lbl = mk("label");
        const cb = mk("input");
        cb.type = "checkbox";
        cb.value = th.value;
        cb.checked = cur.includes(th.value);
        lbl.appendChild(cb);
        lbl.appendChild(mk("span", { text: th.label || th.value }));
        return lbl;
      };
      const makeSection = (title, arr, startCollapsed) => {
        const sec = mk("div", { cls: "ctm-bind-section" });
        const body = mk("div", { cls: "ctm-bind-section-body" });
        const chevron = mk("i", {
          cls: "fa-solid fa-chevron-down",
          style: "font-size:.75em;transition:transform .2s;",
        });
        const header = mk("div", { cls: "ctm-bind-section-header" });
        header.appendChild(chevron);
        header.appendChild(
          mk("span", { text: title + " (" + arr.length + ")" }),
        );
        arr.forEach((th) => body.appendChild(makeThemeLabel(th)));
        sec._collapsed = !!startCollapsed;
        const paint = () => {
          body.style.display = sec._collapsed ? "none" : "";
          chevron.style.transform = sec._collapsed ? "rotate(-90deg)" : "";
        };
        header.addEventListener("click", () => {
          sec._collapsed = !sec._collapsed;
          paint();
        });
        paint();
        sec._body = body;
        sec._chevron = chevron;
        sec._paint = paint;
        sec.appendChild(header);
        sec.appendChild(body);
        return sec;
      };
      const boundThemes = themes.filter((th) => cur.includes(th.value));
      const unboundThemes = themes.filter((th) => !cur.includes(th.value));
      if (boundThemes.length)
        bindListEl.appendChild(makeSection("已绑定", boundThemes, false));
      if (unboundThemes.length)
        bindListEl.appendChild(
          makeSection("未绑定", unboundThemes, boundThemes.length > 0),
        );
    }
    bindListEl.addEventListener("change", updateBindCurBtn);
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      bindListEl.querySelectorAll(".ctm-bind-section").forEach((sec) => {
        if (q) {
          sec._body.style.display = "";
          sec._chevron.style.transform = "";
        } else sec._paint();
      });
      bindListEl.querySelectorAll("label").forEach((l) => {
        l.style.display =
          !q || l.textContent.toLowerCase().includes(q) ? "" : "none";
      });
    });
    updateBindCurBtn();

    wrap.appendChild(bindCurBtn);
    if (themes.length) wrap.appendChild(search);
    wrap.appendChild(bindListEl);

    function apply() {
      const l = load();
      const t = l.find((x) => x.id === id);
      if (!t) return;
      t.themeBindings = Array.from(
        bindListEl.querySelectorAll("input[type=checkbox]:checked"),
      ).map((cb) => cb.value);
      save(l);
      applyTplState(t);
      render();
    }
    if (!ST || typeof ST.callGenericPopup !== "function") {
      notify("warning", "弹窗不可用，绑定操作已取消");
      return;
    }
    ST.callGenericPopup(wrap, ST.POPUP_TYPE.CONFIRM, "", {
      okButton: "保存",
      cancelButton: "取消",
    }).then((result) => {
      if (result === ST.POPUP_RESULT.AFFIRMATIVE) apply();
    });
  }

  function showBatchBindPrompt(ids) {
    const ST = getST();
    const list = load();
    const sel = list.filter((x) => ids.includes(x.id));
    if (!sel.length) return;
    const themes = getAllThemes();
    const curTheme = getCurrentTheme();
    const common = themes
      .map((t) => t.value)
      .filter((v) => sel.every((t) => (t.themeBindings || []).includes(v)));
    const wrap = mk("div", {
      style: "display:flex;flex-direction:column;gap:12px;text-align:left;",
    });
    wrap.appendChild(
      mk("h4", { text: "批量绑定主题", style: "margin:0;text-align:center;" }),
    );
    wrap.appendChild(
      mk("div", {
        cls: "ctm-modal-desc",
        text:
          "保存后，选中的 " +
          sel.length +
          " 个模板的绑定会被统一覆盖成下面勾选的结果；一个都不勾＝这些模板全部改为全局生效。",
      }),
    );

    const bindCurBtn = mk("div", { cls: "menu_button ctm-modal-fullbtn" });
    const search = mk("input", {
      cls: "text_pole",
      attr: { type: "text", placeholder: "搜索主题..." },
      style: "margin:0;",
    });
    const bindListEl = mk("div", { cls: "ctm-bind-list" });

    function findCb(val) {
      return (
        Array.from(bindListEl.querySelectorAll("input[type=checkbox]")).find(
          (cb) => cb.value === val,
        ) || null
      );
    }
    function updateBindCurBtn() {
      const cb = findCb(curTheme);
      const bound = !!(cb && cb.checked);
      bindCurBtn.textContent = "";
      if (!curTheme) {
        bindCurBtn.appendChild(
          mk("i", { cls: "fa-solid fa-triangle-exclamation" }),
        );
        bindCurBtn.append(" 当前未选择主题");
      } else {
        bindCurBtn.appendChild(
          mk("i", {
            cls: bound ? "fa-solid fa-circle-check" : "fa-solid fa-thumbtack",
          }),
        );
        bindCurBtn.append(
          " " + (bound ? "已选当前主题：" : "绑定到当前主题："),
        );
        bindCurBtn.appendChild(mk("span", { text: curTheme }));
      }
      bindCurBtn.style.opacity = curTheme ? "1" : "0.5";
      bindCurBtn.classList.toggle("ctm-baked", bound);
    }
    bindCurBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!curTheme) return;
      const cb = findCb(curTheme);
      if (cb) {
        cb.checked = !cb.checked;
        updateBindCurBtn();
      }
    });

    if (!themes.length) {
      bindListEl.appendChild(
        mk("span", {
          text: "未检测到美化主题",
          style: "font-size:.85em;opacity:.6",
        }),
      );
    } else {
      const makeThemeLabel = (th) => {
        const lbl = mk("label");
        const cb = mk("input");
        cb.type = "checkbox";
        cb.value = th.value;
        cb.checked = common.includes(th.value);
        lbl.appendChild(cb);
        lbl.appendChild(mk("span", { text: th.label || th.value }));
        return lbl;
      };
      const makeSection = (title, arr, startCollapsed) => {
        const sec = mk("div", { cls: "ctm-bind-section" });
        const body = mk("div", { cls: "ctm-bind-section-body" });
        const chevron = mk("i", {
          cls: "fa-solid fa-chevron-down",
          style: "font-size:.75em;transition:transform .2s;",
        });
        const header = mk("div", { cls: "ctm-bind-section-header" });
        header.appendChild(chevron);
        header.appendChild(
          mk("span", { text: title + " (" + arr.length + ")" }),
        );
        arr.forEach((th) => body.appendChild(makeThemeLabel(th)));
        sec._collapsed = !!startCollapsed;
        const paint = () => {
          body.style.display = sec._collapsed ? "none" : "";
          chevron.style.transform = sec._collapsed ? "rotate(-90deg)" : "";
        };
        header.addEventListener("click", () => {
          sec._collapsed = !sec._collapsed;
          paint();
        });
        paint();
        sec._body = body;
        sec._chevron = chevron;
        sec._paint = paint;
        sec.appendChild(header);
        sec.appendChild(body);
        return sec;
      };
      const boundThemes = themes.filter((th) => common.includes(th.value));
      const unboundThemes = themes.filter((th) => !common.includes(th.value));
      if (boundThemes.length)
        bindListEl.appendChild(makeSection("共同绑定", boundThemes, false));
      if (unboundThemes.length)
        bindListEl.appendChild(
          makeSection("未绑定", unboundThemes, boundThemes.length > 0),
        );
    }
    bindListEl.addEventListener("change", updateBindCurBtn);
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      bindListEl.querySelectorAll(".ctm-bind-section").forEach((sec) => {
        if (q) {
          sec._body.style.display = "";
          sec._chevron.style.transform = "";
        } else sec._paint();
      });
      bindListEl.querySelectorAll("label").forEach((l) => {
        l.style.display =
          !q || l.textContent.toLowerCase().includes(q) ? "" : "none";
      });
    });
    updateBindCurBtn();

    wrap.appendChild(bindCurBtn);
    if (themes.length) wrap.appendChild(search);
    wrap.appendChild(bindListEl);

    function apply() {
      const l = load();
      const chosen = Array.from(
        bindListEl.querySelectorAll("input[type=checkbox]:checked"),
      ).map((cb) => cb.value);
      l.forEach((t) => {
        if (ids.includes(t.id)) t.themeBindings = chosen.slice();
      });
      save(l);
      refreshAllEnabled();
      render();
    }
    if (!ST || typeof ST.callGenericPopup !== "function") {
      notify("warning", "弹窗不可用，绑定操作已取消");
      return;
    }
    ST.callGenericPopup(wrap, ST.POPUP_TYPE.CONFIRM, "", {
      okButton: "保存",
      cancelButton: "取消",
    }).then((result) => {
      if (result === ST.POPUP_RESULT.AFFIRMATIVE) apply();
    });
  }

  const STYLE = `
#ctm-block { margin-top:10px; }
#ctm-block > .inline-drawer-content { padding:0 2px; background:none !important; border:none !important; box-shadow:none !important; }
#ctm-toolbar { display:flex; flex-wrap:wrap; gap:4px; margin:8px 0; justify-content:flex-end; align-items:center; }
#ctm-toolbar .menu_button { margin:0 !important; flex:0 0 auto; min-width:0; padding:6px 7px !important; font-size:.8em !important; display:flex; align-items:center; justify-content:center; height:auto; line-height:1.2; }
#ctm-toolbar.ctm-batch-active { justify-content:flex-start; }
#ctm-toolbar .ctm-batch-count { margin-right:auto; align-self:center; font-size:.8em; opacity:.7; white-space:nowrap; }
#ctm-list  { display:flex; flex-direction:column; margin-top:2px; }
.ctm-item  { min-height:28px; padding:2px 6px; border:none; margin-bottom:4px; border-radius:8px; background:var(--black10a,rgba(0,0,0,.03)); transition: background .2s; }
.ctm-item:hover {background:var(--black20a,rgba(0,0,0,.08)); }
.ctm-item, .ctm-group-header { gap:3px !important; }
.ctm-inactive .ctm-item-name { opacity:.5; filter:grayscale(100%); }
.ctm-baked-in .ctm-item-name { text-decoration:line-through; text-decoration-color:var(--SmartThemeQuoteColor,#e0a030); text-decoration-thickness:2px; opacity:.75; }
.ctm-baked-tag, .ctm-dormant-tag { display:inline-flex; align-items:center; font-size:.7em; flex-shrink:0; padding:1px 6px; border-radius:8px; white-space:nowrap; background:var(--black20a,rgba(0,0,0,.12)); line-height:1.2; }
.ctm-baked-tag { opacity:.75; }
.ctm-dormant-tag { opacity:.9; color:var(--SmartThemeQuoteColor,#e0a030); }
.ctm-item-name { font-size:.86em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; cursor:default; transition:opacity .2s; }
.ctm-drag-handle { cursor:grab; opacity:.3; margin-right:6px; padding:4px; touch-action:none; }
.ctm-drag-handle:hover { opacity:1; }
.ctm-dragover { border-top:2px solid var(--SmartThemeMenuHoverColor,#888) !important; }
.ctm-dragover-bottom { border-bottom:2px solid var(--SmartThemeMenuHoverColor,#888) !important; }
.ctm-group-header.ctm-dragover { background:var(--SmartThemeMenuHoverColor, rgba(255,255,255,0.2)) !important; border-top:none !important; }
.ctm-group-header.ctm-dragover-top { border-top:2px solid var(--SmartThemeQuoteColor,#e0a030) !important; }
.ctm-group-header.ctm-dragover-bottom { border-bottom:2px solid var(--SmartThemeQuoteColor,#e0a030) !important; }
.ctm-dragging { opacity:.4 !important; }
.ctm-group { margin-top:2px; }
.ctm-group-header { background:var(--black20a,rgba(0,0,0,.1)); border:1px solid var(--SmartThemeBorderColor,rgba(255,255,255,.25)); border-radius:8px; padding:4px 6px; min-height:28px; margin-bottom:3px; font-size:.9em; font-weight:600; letter-spacing:.01em; transition:background .2s,box-shadow .2s; }
.ctm-group-header:hover { background:var(--black20a,rgba(0,0,0,.1)); box-shadow:0 1px 4px rgba(0,0,0,.12); }
.ctm-group-header.ctm-dragging { opacity:.4; }
.ctm-group-name { cursor:inherit; }
.ctm-group-count { font-size:.90em; opacity:.55; flex-shrink:0; white-space:nowrap; padding:1px 6px; border-radius:10px; background:var(--black20a,rgba(0,0,0,.12));}
.ctm-group-items {padding-left:4px; }
#ctm-edit-panel { gap:6px; margin-top:6px; }
#ctm-edit-panel .text_pole { margin:0; }
#ctm-edit-css { resize:vertical; }
.ctm-empty { font-size:.85em; text-align:center; padding:12px 0; opacity:.55; }
.ctm-clear-btn:hover { color:var(--SmartThemeDangerColor,#e74c3c) !important; }
.ctm-bind-list { display:flex; flex-direction:column; gap:4px; max-height:200px; overflow-y:auto; padding:4px 0; }
.ctm-bind-list label { display:flex; align-items:center; gap:6px; font-size:.85em; cursor:pointer; }
.ctm-bind-section-header { display:flex; align-items:center; gap:6px; font-size:.8em; font-weight:600; opacity:.7; cursor:pointer; padding:5px 2px; user-select:none; }
.ctm-bind-section-header:hover { opacity:1; }
.ctm-bind-section-body { display:flex; flex-direction:column; gap:4px; padding-left:8px; }
.ctm-action-btn { font-size:.9em !important; padding:5px !important; min-width:0 !important; min-height:0 !important; width:auto !important; height:auto !important; display:inline-flex !important; align-items:center; justify-content:center; margin:0 !important; background:transparent !important; border:none !important; box-shadow:none !important; border-radius:5px !important; opacity:.65; transition:opacity .15s,background .15s; }
.ctm-action-btn:hover { opacity:1 !important; background:var(--black20a,rgba(0,0,0,.15)) !important; }
.ctm-action-toggle { font-size:1.3em !important; }
.ctm-baked { color:var(--SmartThemeQuoteColor,#e0a030) !important; }
.ctm-more-hidden { display:none !important; }
.ctm-modal-desc { margin:0; font-size:.82em; opacity:.7; line-height:1.4; }
.ctm-modal-fullbtn { width:100%; box-sizing:border-box; text-align:center; white-space:normal; height:auto; line-height:1.3; padding:8px; margin:0; }
.ctm-chips { display:flex; flex-wrap:wrap; gap:6px; max-height:130px; overflow-y:auto; }
.ctm-chip { display:inline-flex; align-items:center; gap:5px; background:transparent; color:var(--SmartThemeDefaultColor,#eee); padding:5px 12px; border-radius:16px; font-size:.85em; cursor:pointer; border:1px solid var(--SmartThemeBorderColor,rgba(255,255,255,.25)); transition:background .2s,border-color .2s; }
.ctm-chip i { opacity:.55; font-size:.9em; }
.ctm-chip.ctm-chip-active { background:var(--SmartThemeQuoteColor,#e0a030); color:#000; border-color:var(--SmartThemeQuoteColor,#e0a030); }
.ctm-search-clear:hover { opacity:1 !important; color:var(--SmartThemeDangerColor,#e74c3c); }
.ctm-css-snippet { font-size:.72em; font-family:monospace; opacity:.85; padding:2px 8px 5px 22px; margin:-1px 0 2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; border-bottom:1px solid var(--black10a,rgba(0,0,0,.08)); color:var(--SmartThemeEmColor,#aaa); }
.ctm-hl { background:var(--SmartThemeQuoteColor,#e0a030); color:#000; border-radius:2px; padding:0 1px; }
.ctm-ungroup-zone { display:none; align-items:center; justify-content:center; gap:6px; font-size:.8em; opacity:.75; padding:8px; margin-bottom:4px; border:1px dashed var(--SmartThemeBorderColor,rgba(255,255,255,.35)); border-radius:8px; }
#ctm-list.ctm-dragging-item .ctm-ungroup-zone { display:flex; }
.ctm-ungroup-zone.ctm-dragover { background:var(--black20a,rgba(0,0,0,.15)) !important; border:1px dashed var(--SmartThemeQuoteColor,#e0a030) !important; opacity:1; }
.ctm-bind-badge { display:inline-flex !important; align-items:center; gap:2px; }
.ctm-bind-num { font-size:.7em; font-weight:600; }
    `;

  let editingId = null;
  let batchMode = false;
  const batchSel = new Set();
  let _bakedIdsCache = null;
  let searchQuery = "";
  let collapsed = true;
  let _themeListener = null;
  let _themeEl = null;
  let _saveGuardHandler = null;
  let _origFetch = null;
  let _saveAsGuardFetch = null;
  let collapsedGroups = loadCollapsedGroups();

  function resetDrawerGroups() {
    collapsedGroups = new Set(
      load().map((tpl) => tpl.group).filter(Boolean),
    );
    saveCollapsedGroups(collapsedGroups);
    // Search temporarily expands matching groups, so start a fresh drawer view.
    searchQuery = "";
  }

  function applyCollapse() {
    const icon = mainDoc.getElementById("ctm-chevron");
    const content = mainDoc.getElementById("ctm-content");
    if (!icon || !content) return;
    if (collapsed) {
      icon.classList.remove("up", "fa-circle-chevron-up");
      icon.classList.add("down", "fa-circle-chevron-down");
      content.style.display = "none";
    } else {
      icon.classList.remove("down", "fa-circle-chevron-down");
      icon.classList.add("up", "fa-circle-chevron-up");
      content.style.display = "block";
    }
  }
  function updateBatchToolbar() {
    const el = mainDoc.querySelector("#ctm-toolbar .ctm-batch-count");
    if (el) el.textContent = "已选 " + batchSel.size + " 个";
  }
  function ctmEscHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }
  function ctmHighlightName(text, q) {
    const idx = text.toLowerCase().indexOf(q);
    if (idx < 0) return ctmEscHtml(text);
    return (
      ctmEscHtml(text.slice(0, idx)) +
      '<mark class="ctm-hl">' +
      ctmEscHtml(text.slice(idx, idx + q.length)) +
      "</mark>" +
      ctmEscHtml(text.slice(idx + q.length))
    );
  }
  function ctmCssSnippet(text, q) {
    const idx = text.toLowerCase().indexOf(q);
    if (idx < 0) return "";
    const start = Math.max(0, idx - 18);
    const end = Math.min(text.length, idx + q.length + 40);
    const before =
      (start > 0 ? "…" : "") +
      ctmEscHtml(text.slice(start, idx).replace(/\s+/g, " "));
    const match =
      '<mark class="ctm-hl">' +
      ctmEscHtml(text.slice(idx, idx + q.length)) +
      "</mark>";
    const after =
      ctmEscHtml(text.slice(idx + q.length, end).replace(/\s+/g, " ")) +
      (end < text.length ? "…" : "");
    return before + match + after;
  }
  function applySearchFilter() {
    const listEl = mainDoc.getElementById("ctm-list");
    if (!listEl) return;
    const q = batchMode ? "" : (searchQuery || "").trim().toLowerCase();
    listEl.querySelectorAll(".ctm-css-snippet").forEach((el) => el.remove());
    const cssMap = {};
    if (q)
      load().forEach((t) => {
        cssMap[t.id] = t.css || "";
      });
    listEl.querySelectorAll(".ctm-item").forEach((item) => {
      const nameEl = item.querySelector(".ctm-item-name");
      const rawName = nameEl
        ? nameEl.getAttribute("title") || nameEl.textContent
        : "";
      const nameHit = !q || rawName.toLowerCase().includes(q);
      let cssHit = false;
      if (!nameHit && q)
        cssHit = (cssMap[item.dataset.id] || "").toLowerCase().includes(q);
      const hit = nameHit || cssHit;
      item.style.display = hit ? "" : "none";
      if (nameEl) {
        if (q && nameHit) nameEl.innerHTML = ctmHighlightName(rawName, q);
        else nameEl.textContent = rawName;
      }
      if (hit && cssHit) {
        const snip = mk("div", {
          cls: "ctm-css-snippet",
          html: ctmCssSnippet(cssMap[item.dataset.id] || "", q),
        });
        item.insertAdjacentElement("afterend", snip);
      }
    });
    listEl.querySelectorAll(".ctm-group").forEach((g) => {
      const header = g.querySelector(".ctm-group-header");
      const gName = header ? header.dataset.group : "";
      const gItems = g.querySelector(".ctm-group-items");
      const chev = g.querySelector(".ctm-group-header i.ctm-group-chevron");
      const items = Array.from(g.querySelectorAll(".ctm-item"));
      const anyVisible = items.some((it) => it.style.display !== "none");
      g.style.display = !q || anyVisible ? "" : "none";
      if (q) {
        if (gItems) gItems.style.display = anyVisible ? "" : "none";
        if (chev) chev.style.transform = anyVisible ? "" : "rotate(-90deg)";
      } else {
        const isCol = collapsedGroups.has(gName);
        if (gItems) gItems.style.display = isCol ? "none" : "";
        if (chev) chev.style.transform = isCol ? "rotate(-90deg)" : "";
      }
    });
  }
  function updateStatus() {
    const el = mainDoc.getElementById("ctm-status");
    if (!el) return;
    const list = load();
    const bakedSet = getBakedTemplateIds();
    const applied = list.filter((t) => hasBlock(t)).length;
    const bakedCount = list.filter((t) => bakedSet.has(t.id)).length;
    const parts = [];
    if (applied > 0) parts.push("应用 " + applied + " 个");
    if (bakedCount > 0) parts.push("填充 " + bakedCount + " 个");
    el.textContent = parts.length
      ? "当前主题已" + parts.join(" / ")
      : "当前主题暂未应用模板";
  }
  function updateGroupStats() {
    const listEl = mainDoc.getElementById("ctm-list");
    if (!listEl) return;
    const list = load();
    listEl.querySelectorAll(".ctm-group").forEach((g) => {
      const header = g.querySelector(".ctm-group-header");
      if (!header) return;
      const gName = header.dataset.group;
      const gtpls = list.filter((t) => t.group === gName);
      if (!gtpls.length) return;
      const gOn = gtpls.filter((t) => t.enabled === true).length;
      const cntEl = header.querySelector(".ctm-group-count");
      if (cntEl) {
        cntEl.textContent = gOn + "/" + gtpls.length;
        cntEl.title = "本组已启用 " + gOn + " 个 / 共 " + gtpls.length + " 个";
      }
      const tg = header.querySelector(".ctm-action-toggle");
      if (tg) {
        const allOn = gOn === gtpls.length;
        tg.classList.toggle("fa-toggle-on", allOn);
        tg.classList.toggle("fa-toggle-off", !allOn);
        tg.title = allOn ? "关闭整个分组" : "启用整个分组";
        tg.style.color = allOn ? "var(--SmartThemeValidColor,#4caf50)" : "";
        tg.style.opacity = allOn ? "" : "0.5";
      }
    });
  }
  function renderToolbar() {
    const toolbar = mainDoc.getElementById("ctm-toolbar");
    if (!toolbar) return;
    toolbar.innerHTML = "";
    toolbar.classList.toggle("ctm-batch-active", batchMode);
    const btn = (icon, title, fn, extra) =>
      mk("div", {
        cls: "menu_button" + (extra ? " " + extra : ""),
        html: `<i class='fa-solid ${icon}'></i>`,
        title,
        on: {
          click: (e) => {
            e.stopPropagation();
            fn(e);
          },
        },
      });
    if (!batchMode) {
      const searchWrap = mk("div", {
        style:
          "position:relative;display:flex;align-items:center;flex:1 1 60px;min-width:60px;",
      });
      const searchInput = mk("input", {
        cls: "text_pole",
        attr: { type: "text", placeholder: "搜索名称或内容..." },
        style:
          "width:100%;min-width:0;margin:0;height:auto;padding:5px 26px 5px 8px;font-size:.8em;box-sizing:border-box;",
      });
      searchInput.value = searchQuery;
      const clearBtn = mk("span", {
        cls: "ctm-search-clear",
        html: "<i class='fa-solid fa-xmark'></i>",
        title: "清除搜索",
        style:
          "position:absolute;right:7px;cursor:pointer;opacity:.5;font-size:.85em;display:" +
          (searchQuery ? "flex" : "none") +
          ";align-items:center;",
      });
      const syncClear = () => {
        clearBtn.style.display = searchInput.value ? "flex" : "none";
      };
      searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value;
        syncClear();
        applySearchFilter();
      });
      clearBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        searchInput.value = "";
        searchQuery = "";
        syncClear();
        applySearchFilter();
        searchInput.focus();
      });
      searchWrap.appendChild(searchInput);
      searchWrap.appendChild(clearBtn);
      toolbar.appendChild(searchWrap);
      toolbar.appendChild(
        btn("fa-plus", "新建模板", () => {
          editingId = "__new__";
          render();
        }),
      );
      toolbar.appendChild(
        btn("fa-file-import", "导入 (.txt / .docx / .json)", () =>
          triggerImport(),
        ),
      );
      toolbar.appendChild(
        btn("fa-file-export", "备份全部 (.json)", () => triggerExport()),
      );
      toolbar.appendChild(
        btn("fa-list-check", "批量操作", () => {
          batchMode = true;
          batchSel.clear();
          render();
        }),
      );
      toolbar.appendChild(
        btn(
          "fa-broom",
          "卸载清除临时模板",
          () => {
            confirmPopup(
              "将从自定义 CSS 中移除所有临时应用的模板块，并标记它们为“未应用”。\n\n已填充到主题的模板不受影响，数据也不会被删除。继续？",
            ).then((ok) => {
              if (!ok) return;
              clearAllBlocks(true);
              render();
            });
          },
          "ctm-clear-btn",
        ),
      );
    } else {
      toolbar.appendChild(
        mk("span", {
          cls: "ctm-batch-count",
          text: "已选 " + batchSel.size + " 个",
        }),
      );
      toolbar.appendChild(
        btn("fa-check-double", "全选 / 取消全选", () => {
          const list = load();
          if (batchSel.size === list.length) batchSel.clear();
          else list.forEach((t) => batchSel.add(t.id));
          render();
        }),
      );
      const _sel = load().filter((t) => batchSel.has(t.id));
      const _allOn = _sel.length > 0 && _sel.every((t) => t.enabled);
      toolbar.appendChild(
        btn(_allOn ? "fa-toggle-on" : "fa-toggle-off", "开关选中的模板", () => {
          if (!batchSel.size) return;
          const list = load();
          const selected = list.filter((t) => batchSel.has(t.id));
          if (!selected.length) return;
          const turnOn = !selected.every((t) => t.enabled);
          selected.forEach((t) => {
            t.enabled = turnOn;
          });
          save(list);
          refreshAllEnabled();
          render();
        }),
      );
      toolbar.appendChild(
        btn("fa-folder-open", "分组选中", () => {
          if (!batchSel.size) {
            notify("warning", "请先选择模板");
            return;
          }
          showGroupPrompt("", (gName) => {
            const list = load();
            list.forEach((t) => {
              if (batchSel.has(t.id)) {
                if (gName) t.group = gName;
                else delete t.group;
              }
            });
            save(list);
            render();
          });
        }),
      );
      toolbar.appendChild(
        btn("fa-link", "批量绑定主题", () => {
          if (!batchSel.size) {
            notify("warning", "请先选择模板");
            return;
          }
          showBatchBindPrompt([...batchSel]);
        }),
      );
      toolbar.appendChild(
        btn("fa-file-export", "导出选中", () => {
          if (!batchSel.size) {
            notify("warning", "请先选择模板");
            return;
          }
          triggerExport(load().filter((x) => batchSel.has(x.id)));
        }),
      );
      toolbar.appendChild(
        btn(
          "fa-trash-can",
          "删除选中",
          () => {
            if (!batchSel.size) return;
            confirmPopup("删除选中的 " + batchSel.size + " 个模板？").then(
              (ok) => {
                if (!ok) return;
                const list = load().filter((x) => {
                  if (batchSel.has(x.id)) {
                    disableTpl(x);
                    return false;
                  }
                  return true;
                });
                save(list);
                batchSel.clear();
                render();
              },
            );
          },
          "ctm-clear-btn",
        ),
      );
      toolbar.appendChild(
        btn(
          "fa-xmark",
          "退出批量操作",
          () => {
            batchMode = false;
            batchSel.clear();
            render();
          },
          "ctm-baked",
        ),
      );
    }
  }

  function renderItem(tpl) {
    const item = mk("div", {
      cls: "ctm-item flex-container flexnowrap alignitemscenter gap5",
    });
    item.dataset.id = tpl.id;
    const isBaked = getBakedTemplateIds().has(tpl.id);
    if (!tpl.enabled) item.classList.add("ctm-inactive");
    if (isBaked) item.classList.add("ctm-baked-in");

    function makeToggle() {
      const dormant = isDormant(tpl);
      const baked = isBaked;
      const toggle = mk("div", {
        cls:
          "menu_button menu_button_icon fa-solid ctm-action-btn ctm-action-toggle " +
          (tpl.enabled ? "fa-toggle-on" : "fa-toggle-off"),
        title: !tpl.enabled
          ? "点击启用"
          : baked
            ? "已填充进当前主题，开关无实际作用（点击关闭）"
            : dormant
              ? "已启用，但绑定了其它主题，当前主题下不生效（点击禁用）"
              : "点击禁用",
        style:
          "margin-left:auto !important; " +
          (!tpl.enabled
            ? "opacity:0.5;"
            : baked
              ? "color:var(--SmartThemeQuoteColor,#e0a030);opacity:0.55;"
              : dormant
                ? "color:var(--SmartThemeQuoteColor,#e0a030);"
                : "color:var(--SmartThemeValidColor,#4caf50);"),
        on: {
          click: (e) => {
            e.stopPropagation();
            const newState = !tpl.enabled;
            if (newState && getBakedTemplateIds().has(tpl.id)) {
              notify(
                "info",
                "「" + tpl.name + "」已填充进当前主题，无需重复启用",
              );
              return;
            }
            setEnabled(tpl.id, newState);
            tpl.enabled = newState;
            const b = tpl.themeBindings;
            const boundElsewhere =
              b &&
              b.length > 0 &&
              !b.includes(getCurrentTheme()) &&
              !getBakedTemplateIds().has(tpl.id);
            if (boundElsewhere) {
              render();
              return;
            }
            if (newState) {
              toggle.classList.replace("fa-toggle-off", "fa-toggle-on");
              toggle.style.color = "var(--SmartThemeValidColor,#4caf50)";
              toggle.style.opacity = "1";
              item.classList.remove("ctm-inactive");
            } else {
              toggle.classList.replace("fa-toggle-on", "fa-toggle-off");
              toggle.style.color = "";
              toggle.style.opacity = "0.5";
              item.classList.add("ctm-inactive");
            }
            toggle.title = newState ? "点击禁用" : "点击启用";
            updateStatus();
            updateGroupStats();
          },
        },
      });
      return toggle;
    }

    if (batchMode) {
      const cb = mk("input");
      cb.type = "checkbox";
      cb.className = "checkbox";
      cb.checked = batchSel.has(tpl.id);
      cb.addEventListener("change", (e) => {
        e.stopPropagation();
        if (cb.checked) batchSel.add(tpl.id);
        else batchSel.delete(tpl.id);
        updateBatchToolbar();
      });
      item.appendChild(cb);
      item.appendChild(
        mk("span", {
          cls: "flex1 ctm-item-name",
          text: tpl.name,
          title: tpl.name,
        }),
      );
      item.appendChild(makeToggle());
    } else {
      item.appendChild(
        mk("i", {
          cls: "fa-solid fa-grip-vertical ctm-drag-handle",
          title: "拖拽排序",
        }),
      );
      item.appendChild(
        mk("span", {
          cls: "flex1 ctm-item-name",
          text: tpl.name,
          title: tpl.name,
        }),
      );
      if (isBaked)
        item.appendChild(
          mk("span", {
            cls: "ctm-baked-tag",
            text: "已填充",
            title: "这段 CSS 已经写进当前主题里了，不用再重复启用",
          }),
        );
      if (isDormant(tpl))
        item.appendChild(
          mk("span", {
            cls: "ctm-dormant-tag",
            text: "此主题不生效",
            title:
              "这个模板已启用，但它绑定了其它主题，所以在当前主题下不会应用。切换到它绑定的主题、或取消绑定后就会生效。",
          }),
        );

      const b = tpl.themeBindings;
      const cnt = b && b.length ? b.length : 0;
      const bound = cnt > 0;
      const bindBadge = mk("div", {
        cls: "ctm-action-btn ctm-bind-badge" + (bound ? " ctm-baked" : ""),
        html: bound
          ? `<i class='fa-solid fa-link'></i><span class='ctm-bind-num'>${cnt}</span>`
          : `<i class='fa-solid fa-link'></i>`,
        title: bound
          ? "仅在 " + cnt + " 个主题下生效，点击修改绑定"
          : "绑定主题（当前全局生效，点击设置）",
        on: {
          click: (e) => {
            e.stopPropagation();
            showBindPrompt(tpl.id);
          },
        },
      });
      const ed = mk("div", {
        cls: "menu_button menu_button_icon fa-solid fa-pen ctm-action-btn",
        title: "编辑",
        on: {
          click: (e) => {
            e.stopPropagation();
            editingId = tpl.id;
            render();
          },
        },
      });
      const fill = mk("div", {
        cls: "menu_button menu_button_icon fa-solid fa-fill-drip ctm-action-btn",
        title: "填充到当前主题（把这段 CSS 直接写入主题并保存）",
        on: {
          click: (e) => {
            e.stopPropagation();
            confirmPopup(
              "把「" +
                tpl.name +
                "」的 CSS 直接填充写入当前主题并保存？\n\n它会作为普通 CSS 融进主题，之后由你自己管理。",
            ).then((ok) => {
              if (!ok) return;
              if (fillTpl(tpl.id))
                notify(
                  "success",
                  "「" + tpl.name + "」已填充进主题，临时开关已自动关闭",
                );
            });
          },
        },
      });
      const del = mk("div", {
        cls: "menu_button menu_button_icon fa-solid fa-trash-can ctm-action-btn",
        title: "删除",
        on: {
          click: (e) => {
            e.stopPropagation();
            confirmPopup(
              "删除模板「" +
                tpl.name +
                "」？\n\n已临时应用的 CSS 会从编辑框移除。",
            ).then((ok) => {
              if (!ok) return;
              disableTpl(tpl);
              save(load().filter((x) => x.id !== tpl.id));
              render();
            });
          },
        },
      });

      const dup = mk("div", {
        cls: "menu_button menu_button_icon fa-solid fa-copy ctm-action-btn",
        title: "复制此模板",
        on: {
          click: (e) => {
            e.stopPropagation();
            duplicateTpl(tpl.id);
          },
        },
      });
      const actionsWrap = mk("span", {
        cls: "ctm-actions-inline",
        style: "display:none;align-items:center;gap:3px;",
      });
      actionsWrap.appendChild(dup);
      actionsWrap.appendChild(fill);
      actionsWrap.appendChild(del);
      const more = mk("div", {
        cls: "menu_button menu_button_icon fa-solid fa-ellipsis ctm-action-btn",
        title: "更多操作",
        on: {
          click: (e) => {
            e.stopPropagation();
            mainDoc.querySelectorAll(".ctm-actions-inline").forEach((w) => {
              w.style.display = "none";
            });
            mainDoc
              .querySelectorAll(".ctm-more-hidden")
              .forEach((b) => b.classList.remove("ctm-more-hidden"));
            actionsWrap.style.display = "inline-flex";
            more.classList.add("ctm-more-hidden");
            const collapse = (ev) => {
              if (!item.contains(ev.target)) {
                actionsWrap.style.display = "none";
                more.classList.remove("ctm-more-hidden");
                mainDoc.removeEventListener("click", collapse, true);
                mainDoc.removeEventListener("touchstart", collapse, true);
              }
              if (!mainDoc.body.contains(item)) {
                mainDoc.removeEventListener("click", collapse, true);
                mainDoc.removeEventListener("touchstart", collapse, true);
              }
            };
            setTimeout(() => {
              mainDoc.addEventListener("click", collapse, true);
              mainDoc.addEventListener("touchstart", collapse, true);
            }, 0);
          },
        },
      });
      item.appendChild(bindBadge);
      item.appendChild(ed);
      item.appendChild(actionsWrap);
      item.appendChild(more);
      item.appendChild(makeToggle());
    }

    item.draggable = true;
    item.addEventListener("dragstart", (e) => {
      if (batchMode) return;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", tpl.id);
      item.classList.add("ctm-dragging");
      mainDoc.getElementById("ctm-list")?.classList.add("ctm-dragging-item");
    });
    item.addEventListener("dragend", () => {
      item.classList.remove("ctm-dragging");
      mainDoc.getElementById("ctm-list")?.classList.remove("ctm-dragging-item");
    });
    item.addEventListener("dragover", (e) => {
      if (batchMode) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const rect = item.getBoundingClientRect();
      const after = e.clientY - rect.top > rect.height / 2;
      item.classList.remove("ctm-dragover", "ctm-dragover-bottom");
      item.classList.add(after ? "ctm-dragover-bottom" : "ctm-dragover");
    });
    item.addEventListener("dragleave", () =>
      item.classList.remove("ctm-dragover", "ctm-dragover-bottom"),
    );
    item.addEventListener("drop", (e) => {
      if (batchMode) return;
      e.preventDefault();
      item.classList.remove("ctm-dragover", "ctm-dragover-bottom");
      const draggedId = e.dataTransfer.getData("text/plain");
      if (
        draggedId &&
        !draggedId.startsWith("group:") &&
        draggedId !== tpl.id
      ) {
        const rect = item.getBoundingClientRect();
        const after = e.clientY - rect.top > rect.height / 2;
        reorderTemplate(draggedId, tpl.id, after);
      } else if (draggedId && draggedId.startsWith("group:") && tpl.group) {
        const fromG = draggedId.slice(6);
        const toG = tpl.group;
        if (fromG && toG && fromG !== toG) reorderGroup(fromG, toG, false);
      }
    });
    return item;
  }

  function render() {
    const listEl = mainDoc.getElementById("ctm-list");
    const editEl = mainDoc.getElementById("ctm-edit-panel");
    const toolbarEl = mainDoc.getElementById("ctm-toolbar");
    if (!listEl || !editEl) return;
    const templates = load();

    if (editingId !== null) {
      if (collapsed) {
        collapsed = false;
        applyCollapse();
      }
      listEl.style.display = "none";
      if (toolbarEl) toolbarEl.style.display = "none";
      editEl.style.display = "";
      editEl.innerHTML = "";
      const isNew = editingId === "__new__";
      const tpl = isNew ? null : templates.find((x) => x.id === editingId);
      if (!isNew && !tpl) {
        editingId = null;
        render();
        return;
      }

      const nameGroupRow = mk("div", {
        cls: "flex-container gap5",
        style: "margin-bottom:4px; align-items: center;",
      });
      const nameInput = mk("input", {
        id: "ctm-edit-name",
        cls: "text_pole",
        attr: { type: "text", placeholder: "模板名称" },
        style: "flex:1; margin:0;",
      });
      const groupInput = mk("input", {
        id: "ctm-edit-group",
        cls: "text_pole",
        attr: {
          type: "text",
          placeholder: "所属分组 (点击设置)",
          readonly: true,
        },
        style: "flex:1; margin:0; cursor:pointer; text-align:center;",
      });
      nameInput.value = tpl?.name || "";
      groupInput.value = tpl?.group || "";
      groupInput.addEventListener("click", (e) => {
        e.stopPropagation();
        showGroupPrompt(groupInput.value, (v) => {
          groupInput.value = v;
        });
      });
      nameGroupRow.appendChild(nameInput);
      nameGroupRow.appendChild(groupInput);
      const maxBtn = mk("div", {
        cls: "menu_button menu_button_icon fa-solid fa-maximize editor_maximize",
        title: "放大编辑",
        attr: { "data-for": "ctm-edit-css", "data-tab": "1" },
      });
      nameGroupRow.appendChild(maxBtn);

      const taRow = mk("div", {
        cls: "flex-container flexnowrap gap5",
        style: "align-items:flex-start",
      });
      const cssTA = mk("textarea", {
        id: "ctm-edit-css",
        cls: "text_pole monospace flex1",
      });
      cssTA.rows = 8;
      cssTA.placeholder = "/* CSS 代码 */";
      cssTA.value = tpl?.css || "";
      cssTA.style.resize = "vertical";
      taRow.appendChild(cssTA);

      const btnRow = mk("div", { cls: "flex-container gap5" });
      const saveBtn = mk("div", {
        cls: "menu_button flex1",
        text: "保存",
        on: {
          click: (e) => {
            e.stopPropagation();
            const name = nameInput.value.trim(),
              css = cssTA.value,
              gName = groupInput.value.trim();
            if (!name) {
              notify("warning", "请输入模板名称");
              nameInput.focus();
              return;
            }
            const themeBindings = isNew ? [] : tpl.themeBindings || [];
            const list = load();
            if (isNew) {
              const newTpl = {
                id: genId(),
                name,
                css,
                enabled: false,
                themeBindings,
              };
              if (gName) newTpl.group = gName;
              list.push(newTpl);
              save(list);
            } else {
              const i = list.findIndex((x) => x.id === editingId);
              if (i >= 0) {
                const oldCss = list[i].css || "";
                const cssChanged = oldCss.trim() !== String(css).trim();
                const wasBaked = getBakedTemplateIds().has(editingId);
                list[i].name = name;
                list[i].css = css;
                list[i].themeBindings = themeBindings;
                if (gName) list[i].group = gName;
                else delete list[i].group;
                save(list);
                _bakedIdsCache = null;
                let deferred = false;
                if (wasBaked && cssChanged) {
                  if (syncBakedCss(oldCss, css)) {
                    if (saveTheme()) {
                      deferred = true;
                      notify("success", "已同步更新填充进主题的 CSS");
                    }
                  } else {
                    notify(
                      "warning",
                      "「" +
                        name +
                        "」已融进当前主题，但没能自动定位到对应位置，请手动核对主题 CSS",
                    );
                  }
                }
                if (deferred) {
                  const syncedId = list[i].id;
                  setTimeout(() => {
                    _bakedIdsCache = null;
                    const l2 = load();
                    const t2 = l2.find((x) => x.id === syncedId);
                    if (t2) applyTplState(t2);
                    if (editingId === null) render();
                  }, 0);
                } else {
                  _bakedIdsCache = null;
                  applyTplState(list[i]);
                }
              }
            }
            editingId = null;
            render();
          },
        },
      });
      const cancelBtn = mk("div", {
        cls: "menu_button flex1",
        text: "取消",
        on: {
          click: (e) => {
            e.stopPropagation();
            editingId = null;
            render();
          },
        },
      });
      btnRow.appendChild(saveBtn);
      btnRow.appendChild(cancelBtn);
      editEl.appendChild(nameGroupRow);
      editEl.appendChild(taRow);
      editEl.appendChild(btnRow);
      return;
    }

    editEl.style.display = "none";
    listEl.style.display = "";
    if (toolbarEl) toolbarEl.style.display = "";
    renderToolbar();
    listEl.innerHTML = "";

    if (!templates.length) {
      listEl.appendChild(
        mk("div", {
          cls: "ctm-empty",
          text: "暂无模板，点击「新建」或从文件导入",
        }),
      );
      updateStatus();
      return;
    }

    const { ungrouped, groups } = groupTemplates(templates);
    if (!batchMode && groups.size > 0) {
      const uz = mk("div", {
        cls: "ctm-ungroup-zone",
        html: "<i class='fa-solid fa-inbox'></i> 拖到这里移出分组",
      });
      uz.addEventListener("dragover", (e) => {
        e.preventDefault();
        uz.classList.add("ctm-dragover");
      });
      uz.addEventListener("dragleave", () =>
        uz.classList.remove("ctm-dragover"),
      );
      uz.addEventListener("drop", (e) => {
        e.preventDefault();
        uz.classList.remove("ctm-dragover");
        const draggedId = e.dataTransfer.getData("text/plain");
        if (!draggedId || draggedId.startsWith("group:")) return;
        ungroupTemplate(draggedId);
      });
      listEl.appendChild(uz);
    }
    for (const tpl of ungrouped) listEl.appendChild(renderItem(tpl));

    const currentGroups = Array.from(groups.keys());
    const oldGroupOrder = loadGroupOrder();
    let groupOrder = oldGroupOrder.slice();
    currentGroups.forEach((g) => {
      if (!groupOrder.includes(g)) groupOrder.push(g);
    });
    groupOrder = groupOrder.filter((g) => currentGroups.includes(g));
    const orderChanged =
      groupOrder.length !== oldGroupOrder.length ||
      groupOrder.some((g, i) => g !== oldGroupOrder[i]);
    if (orderChanged) saveGroupOrder(groupOrder);
    let _cgChanged = false;
    [...collapsedGroups].forEach((g) => {
      if (!currentGroups.includes(g)) {
        collapsedGroups.delete(g);
        _cgChanged = true;
      }
    });
    if (_cgChanged) saveCollapsedGroups(collapsedGroups);

    groupOrder.forEach((gName) => {
      const gtpls = groups.get(gName);
      if (!gtpls) return;
      const groupDiv = mk("div", { cls: "ctm-group" });
      const gHeader = mk("div", {
        cls: "ctm-group-header flex-container flexnowrap alignitemscenter gap5",
      });
      gHeader.dataset.group = gName;
      if (batchMode) {
        const gcb = mk("input");
        gcb.type = "checkbox";
        gcb.className = "checkbox";
        gcb.checked = gtpls.every((t) => batchSel.has(t.id));
        gcb.indeterminate =
          !gcb.checked && gtpls.some((t) => batchSel.has(t.id));
        gcb.addEventListener("change", (e) => {
          e.stopPropagation();
          gtpls.forEach((t) => {
            if (gcb.checked) batchSel.add(t.id);
            else batchSel.delete(t.id);
          });
          render();
        });
        gHeader.appendChild(gcb);
      } else {
        gHeader.appendChild(
          mk("i", {
            cls: "fa-solid fa-grip-vertical ctm-drag-handle",
            title: "拖拽排序分组",
          }),
        );
      }

      const gIsCollapsed = collapsedGroups.has(gName);
      const gEndChevron = mk("i", {
        cls: "fa-solid fa-chevron-down ctm-group-chevron",
        title: "展开 / 折叠分组",
        style:
          "font-size:.8em;flex-shrink:0;cursor:pointer;opacity:.55;padding:2px 4px;transition:transform .2s,opacity .2s;" +
          (gIsCollapsed ? "transform:rotate(-90deg);" : ""),
      });
      const gNameArea = mk("div", {
        cls: "flex1 flex-container flexnowrap alignitemscenter",
        style: "cursor:pointer;min-width:0;gap:4px",
      });
      gNameArea.appendChild(mk("span", { cls: "ctm-group-name", text: gName }));
      gHeader.appendChild(gNameArea);

      const gOn = gtpls.filter((t) => t.enabled === true).length;
      const gCount = mk("span", {
        cls: "ctm-group-count",
        text: gOn + "/" + gtpls.length,
        title: "本组已启用 " + gOn + " 个 / 共 " + gtpls.length + " 个",
      });

      if (batchMode) {
        gHeader.appendChild(gCount);
      } else {
        const gFill = mk("div", {
          cls: "menu_button menu_button_icon fa-solid fa-fill-drip ctm-action-btn",
          title: "把整个分组的 CSS 一起填充到当前主题",
          on: {
            click: (e) => {
              e.stopPropagation();
              confirmPopup(
                "把分组「" +
                  gName +
                  "」里 " +
                  gtpls.length +
                  " 个模板的 CSS 一起填充写入当前主题并保存？\n\n它们会作为普通 CSS 融进主题，之后由你自己管理。",
              ).then((ok) => {
                if (!ok) return;
                if (fillGroup(gName))
                  notify(
                    "success",
                    "分组「" + gName + "」已填充进主题，临时开关已自动关闭",
                  );
              });
            },
          },
        });
        const gRename = mk("div", {
          cls: "menu_button menu_button_icon fa-solid fa-pen ctm-action-btn",
          title: "重命名分组",
          on: {
            click: (e) => {
              e.stopPropagation();
              showGroupPrompt(gName, (newName) => {
                if (!newName || newName === gName) return;
                const list = load();
                list.forEach((t) => {
                  if (t.group === gName) t.group = newName;
                });
                if (collapsedGroups.has(gName)) {
                  collapsedGroups.delete(gName);
                  collapsedGroups.add(newName);
                  saveCollapsedGroups(collapsedGroups);
                }
                save(list);
                render();
              });
            },
          },
        });
        const gDisband = mk("div", {
          cls: "menu_button menu_button_icon fa-solid fa-folder-minus ctm-action-btn",
          title: "解散分组",
          on: {
            click: (e) => {
              e.stopPropagation();
              confirmPopup(
                "解散分组「" +
                  gName +
                  "」？分组里的模板会变回未分组状态，模板本身不会被删除。",
              ).then((ok) => {
                if (!ok) return;
                const list = load();
                list.forEach((t) => {
                  if (t.group === gName) delete t.group;
                });
                save(list);
                render();
              });
            },
          },
        });
        const gBind = mk("div", {
          cls: "menu_button menu_button_icon fa-solid fa-link ctm-action-btn",
          title: "批量绑定本组主题",
          on: {
            click: (e) => {
              e.stopPropagation();
              showBatchBindPrompt(gtpls.map((t) => t.id));
            },
          },
        });
        const gActionsWrap = mk("span", {
          cls: "ctm-actions-inline",
          style: "display:none;align-items:center;gap:3px;",
        });
        gActionsWrap.appendChild(gBind);
        gActionsWrap.appendChild(gFill);
        gActionsWrap.appendChild(gDisband);
        const gMore = mk("div", {
          cls: "menu_button menu_button_icon fa-solid fa-ellipsis ctm-action-btn",
          title: "更多操作",
          on: {
            click: (e) => {
              e.stopPropagation();
              mainDoc.querySelectorAll(".ctm-actions-inline").forEach((w) => {
                w.style.display = "none";
              });
              mainDoc
                .querySelectorAll(".ctm-more-hidden")
                .forEach((b) => b.classList.remove("ctm-more-hidden"));
              gActionsWrap.style.display = "inline-flex";
              gMore.classList.add("ctm-more-hidden");
              const collapse = (ev) => {
                if (!gHeader.contains(ev.target)) {
                  gActionsWrap.style.display = "none";
                  gMore.classList.remove("ctm-more-hidden");
                  mainDoc.removeEventListener("click", collapse, true);
                  mainDoc.removeEventListener("touchstart", collapse, true);
                }
              };
              setTimeout(() => {
                mainDoc.addEventListener("click", collapse, true);
                mainDoc.addEventListener("touchstart", collapse, true);
              }, 0);
            },
          },
        });
        const gAllOn = gtpls.every((t) => t.enabled === true);
        const gToggle = mk("div", {
          cls:
            "menu_button menu_button_icon fa-solid ctm-action-btn ctm-action-toggle " +
            (gAllOn ? "fa-toggle-on" : "fa-toggle-off"),
          title: gAllOn ? "关闭整个分组" : "启用整个分组",
          style: gAllOn
            ? "color:var(--SmartThemeValidColor,#4caf50);"
            : "opacity:0.5;",
          on: {
            click: (e) => {
              e.stopPropagation();
              const cur = load().filter((t) => t.group === gName);
              const nowAllOn = cur.length > 0 && cur.every((t) => t.enabled === true);
              setGroupEnabled(gName, !nowAllOn);
            },
          },
        });
        gHeader.appendChild(gRename);
        gHeader.appendChild(gActionsWrap);
        gHeader.appendChild(gMore);
        gHeader.appendChild(gCount);
        gHeader.appendChild(gToggle);
      }
      gHeader.appendChild(gEndChevron);
      gHeader.draggable = !batchMode;
      gHeader.addEventListener("dragstart", (e) => {
        if (batchMode) return;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "group:" + gName);
        gHeader.classList.add("ctm-dragging");
      });
      gHeader.addEventListener("dragend", () =>
        gHeader.classList.remove("ctm-dragging"),
      );
      gHeader.addEventListener("dragover", (e) => {
        if (batchMode) return;
        e.preventDefault();
        const rect = gHeader.getBoundingClientRect();
        const after = e.clientY - rect.top > rect.height / 2;
        gHeader.classList.remove("ctm-dragover", "ctm-dragover-top");
        gHeader.classList.add(after ? "ctm-dragover" : "ctm-dragover-top");
        if (collapsedGroups.has(gName) && !gHeader._expandTimer) {
          gHeader._expandTimer = setTimeout(() => {
            collapsedGroups.delete(gName);
            saveCollapsedGroups(collapsedGroups);
            gItems.style.display = "";
            gEndChevron.style.transform = "";
            gHeader._expandTimer = null;
          }, 500);
        }
      });
      gHeader.addEventListener("dragleave", () => {
        gHeader.classList.remove("ctm-dragover", "ctm-dragover-top");
        if (gHeader._expandTimer) {
          clearTimeout(gHeader._expandTimer);
          gHeader._expandTimer = null;
        }
      });
      gHeader.addEventListener("drop", (e) => {
        if (batchMode) return;
        e.preventDefault();
        gHeader.classList.remove("ctm-dragover", "ctm-dragover-top");
        if (gHeader._expandTimer) {
          clearTimeout(gHeader._expandTimer);
          gHeader._expandTimer = null;
        }
        const data = e.dataTransfer.getData("text/plain");
        if (!data) return;
        const rect = gHeader.getBoundingClientRect();
        const after = e.clientY - rect.top > rect.height / 2;
        if (data.startsWith("group:")) {
          const fromG = data.slice(6);
          if (fromG && fromG !== gName) reorderGroup(fromG, gName, after);
          return;
        }
        if (after) dropIntoGroup(data, gName);
        else dropAboveGroup(data, gName);
      });

      groupDiv.appendChild(gHeader);
      const gItems = mk("div", { cls: "ctm-group-items" });
      if (gIsCollapsed) gItems.style.display = "none";
      for (const tpl of gtpls) gItems.appendChild(renderItem(tpl));
      groupDiv.appendChild(gItems);
      listEl.appendChild(groupDiv);
      const toggleGroupCollapse = (e) => {
        e.stopPropagation();
        e.preventDefault();
        const nowCollapsed = !collapsedGroups.has(gName);
        if (nowCollapsed) collapsedGroups.add(gName);
        else collapsedGroups.delete(gName);
        saveCollapsedGroups(collapsedGroups);
        gItems.style.display = nowCollapsed ? "none" : "";
        gEndChevron.style.transform = nowCollapsed ? "rotate(-90deg)" : "";
      };
      gNameArea.addEventListener("click", toggleGroupCollapse);
      gEndChevron.addEventListener("click", toggleGroupCollapse);
    });
    applySearchFilter();
    updateStatus();
  }

  function setupSaveGuard() {
    if (_saveGuardHandler) return;
    _saveGuardHandler = (e) => {
      const btn =
        e.target.closest &&
        e.target.closest("#ui_preset_export_button, #ui-preset-update-button");
      if (!btn) return;

      const ta = getTA();
      if (!ta) return;

      const list = load();
      const withBlocks = ta.value;
      let clean = withBlocks;
      list.forEach((t) => {
        clean = stripById(clean, t.id);
      });
      if (clean === withBlocks) return;

      let power_user = null;
      try {
        const ST =
          window.SillyTavern || (window.parent && window.parent.SillyTavern);
        if (ST && typeof ST.getContext === "function") {
          power_user = ST.getContext().powerUserSettings;
        }
      } catch (err) {}

      const setValue = (val) => {
        ta.value = val;
        _bakedIdsCache = null;
        if (power_user) power_user.custom_css = val;
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      };

      setValue(clean);

      const restore = () => setValue(withBlocks);
      const isExportBtn = btn.id === "ui_preset_export_button";

      if (isExportBtn) {
        let restored = false;
        const doRestore = () => {
          if (restored) return;
          restored = true;
          if (fallbackTimer) clearTimeout(fallbackTimer);
          if (origCreateElement) mainDoc.createElement = origCreateElement;
          restore();
        };
        const origCreateElement = mainDoc.createElement.bind(mainDoc);
        let hooked = true;
        mainDoc.createElement = function (tag) {
          const el = origCreateElement(tag);
          if (hooked && String(tag).toLowerCase() === "a") {
            hooked = false;
            mainDoc.createElement = origCreateElement;
            const origClick = el.click.bind(el);
            el.click = function () {
              const r = origClick();
              Promise.resolve().then(doRestore);
              return r;
            };
          }
          return el;
        };
        const fallbackTimer = setTimeout(doRestore, 5000);
      } else {
        Promise.resolve().then(restore);
      }
    };
    mainDoc.addEventListener("click", _saveGuardHandler, true);
  }

  function setupSaveAsGuard() {
    if (_saveAsGuardFetch) return;
    let win;
    try {
      win = window.parent;
    } catch (e) {
      win = window;
    }
    if (!win || typeof win.fetch !== "function") return;
    _origFetch = win.fetch.bind(win);
    _saveAsGuardFetch = function (input, init) {
      try {
        const urlStr =
          typeof input === "string" ? input : (input && input.url) || "";
        if (
          urlStr.indexOf("/api/themes/save") !== -1 &&
          init &&
          typeof init.body === "string"
        ) {
          const body = JSON.parse(init.body);
          if (typeof body.custom_css === "string") {
            let clean = body.custom_css;
            load().forEach((t) => {
              clean = stripById(clean, t.id);
            });
            if (clean !== body.custom_css) {
              body.custom_css = clean;
              init = Object.assign({}, init, { body: JSON.stringify(body) });
            }
          }
        }
      } catch (e) {}
      return _origFetch(input, init);
    };
    win.fetch = _saveAsGuardFetch;
  }

  function init() {
    mainDoc.getElementById("ctm-block")?.remove();
    mainDoc.getElementById("ctm-style")?.remove();
    const styleEl = mk("style", { id: "ctm-style" });
    styleEl.textContent = STYLE;
    mainDoc.head.appendChild(styleEl);
    const anchor = mainDoc.getElementById("CustomCSS-block");
    if (!anchor) {
      setTimeout(init, 500);
      return;
    }

    const block = mk("div", {
      id: "ctm-block",
      cls: "inline-drawer wide100p flexFlowColumn",
    });
    const hdr = mk("div", {
      cls: "inline-drawer-toggle inline-drawer-header standoutHeader",
    });
    const titleWrap = mk("div", {
      cls: "flex1 flex-container alignitemscenter",
      style: "min-width:0;gap:8px;",
    });
    titleWrap.appendChild(mk("b", { text: "CSS 模板" }));
    titleWrap.appendChild(
      mk("span", {
        id: "ctm-status",
        style:
          "font-size:.85em;opacity:.75;margin-left:auto;padding-left:8px;font-weight:normal;text-align:right;color:var(--SmartThemeEmColor);",
      }),
    );
    hdr.appendChild(titleWrap);
    const chevron = mk("div", {
      id: "ctm-chevron",
      cls: "inline-drawer-icon fa-solid fa-circle-chevron-down down",
    });
    hdr.appendChild(chevron);
    block.appendChild(hdr);

    const contentDiv = mk("div", {
      id: "ctm-content",
      cls: "inline-drawer-content",
      style: "display:none",
    });
    contentDiv.appendChild(mk("div", { id: "ctm-toolbar" }));
    contentDiv.appendChild(mk("div", { id: "ctm-list" }));
    contentDiv.appendChild(
      mk("div", {
        id: "ctm-edit-panel",
        cls: "flex-container flexFlowColumn",
        style: "display:none",
      }),
    );
    block.appendChild(contentDiv);
    anchor.insertAdjacentElement("afterend", block);
    // Own this drawer's toggle so state does not depend on host event timing.
    hdr.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      collapsed = !collapsed;
      if (!collapsed) {
        resetDrawerGroups();
        render();
      }
      applyCollapse();
    });
    applyCollapse();
    setTimeout(applyCollapse, 300);

    const _customTa = mainDoc.getElementById("customCSS");
    if (_customTa && !_customTa._ctmCacheHook) {
      _customTa._ctmCacheHook = true;
      _customTa.addEventListener("input", () => {
        _bakedIdsCache = null;
      });
    }

    render();
    reapplyEnabled();
    initTouchDrag();
    setupSaveGuard();
    setupSaveAsGuard();
    if (!_themeEl) {
      _themeEl = mainDoc.getElementById("themes");
      if (_themeEl) {
        _themeListener = () => {
          const run = () => {
            _bakedIdsCache = null;
            refreshAllEnabled();
            if (editingId === null) render();
          };
          run();
          setTimeout(run, 300);
          setTimeout(run, 1200);
        };
        _themeEl.addEventListener("change", _themeListener);
      }
    }
    setTimeout(() => {
      if (editingId === null) render();
    }, 500);
    setTimeout(() => {
      if (editingId === null) render();
    }, 1500);
  }

  init();

  $(window).on("pagehide", (e) => {
    if (e.originalEvent && e.originalEvent.persisted) return;
    mainDoc.getElementById("ctm-block")?.remove();
    mainDoc.getElementById("ctm-style")?.remove();
    if (_themeEl && _themeListener) {
      _themeEl.removeEventListener("change", _themeListener);
      _themeEl = null;
      _themeListener = null;
    }
    if (_saveGuardHandler) {
      mainDoc.removeEventListener("click", _saveGuardHandler, true);
      _saveGuardHandler = null;
    }
    if (_saveAsGuardFetch && _origFetch) {
      let _win;
      try {
        _win = window.parent;
      } catch (e) {
        _win = window;
      }
      if (_win && _win.fetch === _saveAsGuardFetch) _win.fetch = _origFetch;
      _saveAsGuardFetch = null;
      _origFetch = null;
    }
  });
});
