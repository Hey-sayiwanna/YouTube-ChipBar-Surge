/**
 * YouTube 首页顶栏标签调控 (Surge Binary Protobuf Engine)
 * Version: 1.0.2 (修复偶发不生效：Maasea 超时不再连累标签重排；标签栏定位增加兜底搜索；每次输出一行状态日志)
 * 基于 1.0.1 (修复点 All 黑屏：移除冷启动强切流与 All 伪造 f3 注入，100% 原字节无损切片重排)
 * Author: Hey-sayiwanna
 *
 * 核心特性:
 * 1. 纯字节切片无损重排：对每个保留胶囊直接原样复用原始 Protobuf 字节切片 (rawField)，不篡改 All 的无端点复位属性与选中态，彻底杜绝切换回 All 时黑屏。
 * 2. 默认将 New to you（全新推荐，通过语言无关枚举 ATTRIBUTE_FILTER_TYPE_EXPLORE 识别）固定在 All 右侧第 2 位（也可设为 first 排第 1 位）。
 * 3. 支持置顶常用标签（如 Recently uploaded / 最新上传）、隐藏杂项标签（如 Watched / 已观看）、开启「仅保留核心标签」以及隐藏末尾 Send feedback 按钮。
 * 4. 与 Maasea Youtube (Music) Enhance 无缝共存：自动缓存并链式调用上游 youtube.response.js 去广告，内置信息流空壳与相邻双分割线清理。
 */

(() => {
  "use strict";

  const REAL_DONE = $done;
  const RAW_ARG = typeof $argument !== "undefined" ? $argument : "";
  const MAASEA_CODE_KEY = "yt_maasea_resp_code_v1";
  const MAASEA_TS_KEY = "yt_maasea_resp_ts_v1";
  const MAASEA_URL = "https://raw.githubusercontent.com/Maasea/sgmodule/master/Script/Youtube/youtube.response.js";
  const MAASEA_TTL_MS = 24 * 3600 * 1000;

  const VERSION = "1.0.2";
  const MAASEA_BUDGET_MS = 6000; // Maasea 链式去广告的最长等待；超时后仍交付标签重排结果
  const START_TS = Date.now();
  const STATUS = { bar: "无标签栏", maasea: "未执行" };

  let doneCalled = false;
  function safeDone(obj) {
    if (doneCalled) return;
    doneCalled = true;
    try {
      console.log("[YT-ChipBar v" + VERSION + "] 标签栏=" + STATUS.bar + " · Maasea=" + STATUS.maasea + " · " + (Date.now() - START_TS) + "ms");
    } catch (_) {}
    REAL_DONE(obj || {});
  }

  // Maasea 迟迟不返回时：不再原样放行，而是用原始响应单独做标签重排后交付（本条请求不去广告，但标签顺序照常生效）
  const safetyTimer = setTimeout(() => {
    if (doneCalled) return;
    STATUS.maasea = "超时跳过";
    let obj = {};
    try {
      const res = processBrowseResponse(initialBody);
      if (res.changed) obj = { body: res.bytes };
    } catch (_) {}
    safeDone(obj);
  }, MAASEA_BUDGET_MS);
  function finish(obj) {
    clearTimeout(safetyTimer);
    safeDone(obj);
  }

  if (typeof $response === "undefined" || !($response.body instanceof Uint8Array) || $response.body.length === 0) {
    return finish({});
  }
  const initialBody = $response.body;

  // ---------------- 参数解析 ----------------
  function parseArgs(argStr) {
    const cfg = {
      ntyPos: "second",         // second (推荐稳妥：All第1、New to you第2) | first (New to you第1、All第2) | keep
      coreOnly: false,          // 仅保留核心标签（All / New to you / 置顶标签）
      pinKeywords: ["recently uploaded", "最新上传"],
      hideKeywords: ["watched", "已观看"],
      hideFeedback: true,       // 隐藏末尾 Send feedback 按钮
      hideCompass: false,       // 隐藏左侧探索指南针图标
      chainMaasea: true,        // 链式执行 Maasea 去广告逻辑
      captionLang: "off",
      blockUpload: true,
      blockImmersive: true,
      blockShorts: false,
      debug: false,
    };
    if (!argStr) return cfg;

    let obj = null;
    if (typeof argStr === "object") {
      obj = argStr;
    } else if (typeof argStr === "string") {
      const trimmed = argStr.trim();
      if (trimmed.startsWith("{")) {
        try {
          obj = JSON.parse(trimmed);
        } catch (_) {}
      }
      if (!obj) {
        obj = {};
        for (const part of trimmed.split("&")) {
          const eq = part.indexOf("=");
          if (eq > 0) {
            const k = decodeURIComponent(part.slice(0, eq).trim());
            const v = decodeURIComponent(part.slice(eq + 1).trim());
            obj[k] = v;
          }
        }
      }
    }
    if (!obj) return cfg;

    const toBool = (v, def) => {
      if (typeof v === "boolean") return v;
      if (typeof v === "string") {
        const s = v.trim().toLowerCase();
        if (s === "true" || s === "1" || s === "on" || s === "yes") return true;
        if (s === "false" || s === "0" || s === "off" || s === "no") return false;
      }
      return def;
    };
    const toList = (v, def) => {
      if (v === undefined || v === null) return def;
      const s = String(v).trim();
      if (!s || s.toLowerCase() === "off" || s.toLowerCase() === "none") return [];
      return s
        .split(/[,，|]/)
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean);
    };

    if (obj.ntyPos) {
      const p = String(obj.ntyPos).trim().toLowerCase();
      if (p === "first" || p === "1" || p === "before_all") cfg.ntyPos = "first";
      else if (p === "second" || p === "2" || p === "after_all") cfg.ntyPos = "second";
      else if (p === "keep" || p === "off") cfg.ntyPos = "keep";
    }
    cfg.coreOnly = toBool(obj.coreOnly, cfg.coreOnly);
    cfg.pinKeywords = toList(obj.pinKeywords, cfg.pinKeywords);
    cfg.hideKeywords = toList(obj.hideKeywords, cfg.hideKeywords);
    cfg.hideFeedback = toBool(obj.hideFeedback, cfg.hideFeedback);
    cfg.hideCompass = toBool(obj.hideCompass, cfg.hideCompass);
    cfg.chainMaasea = toBool(obj.chainMaasea, cfg.chainMaasea);
    if (obj.captionLang !== undefined) cfg.captionLang = String(obj.captionLang).trim() || "off";
    cfg.blockUpload = toBool(obj.blockUpload, cfg.blockUpload);
    cfg.blockImmersive = toBool(obj.blockImmersive, cfg.blockImmersive);
    cfg.blockShorts = toBool(obj.blockShorts, cfg.blockShorts);
    cfg.debug = toBool(obj.debug, cfg.debug);
    return cfg;
  }

  const CFG = parseArgs(RAW_ARG);
  function log(...args) {
    if (CFG.debug) console.log("[YT-ChipBar]", ...args);
  }

  const utf8Dec = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8", { fatal: false }) : null;
  function decodeUtf8(u8) {
    if (!u8 || u8.length === 0) return "";
    if (utf8Dec) return utf8Dec.decode(u8);
    let out = "", i = 0;
    while (i < u8.length) {
      const c = u8[i++];
      if (c < 128) out += String.fromCharCode(c);
      else if (c > 191 && c < 224) out += String.fromCharCode(((c & 31) << 6) | (u8[i++] & 63));
      else if (c > 239 && c < 365) {
        const u = (((c & 7) << 18) | ((u8[i++] & 63) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63)) - 0x10000;
        out += String.fromCharCode(0xd800 + (u >> 10), 0xdc00 + (u & 1023));
      } else {
        out += String.fromCharCode(((c & 15) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63));
      }
    }
    return out;
  }

  // ---------------- 零拷贝 Protobuf Wire 工具 ----------------
  function readVarint(buf, pos) {
    let val = 0;
    let mult = 1;
    const n = buf.length;
    while (pos < n) {
      const b = buf[pos++];
      val += (b & 0x7f) * mult;
      if ((b & 0x80) === 0) return { val, pos };
      mult *= 128;
    }
    throw new Error("Truncated varint");
  }

  function encodeVarint(num) {
    const bytes = [];
    let v = Math.floor(num);
    while (v >= 128) {
      bytes.push((v % 128) | 0x80);
      v = Math.floor(v / 128);
    }
    bytes.push(v);
    return new Uint8Array(bytes);
  }

  function encodeLenField(fieldNum, payloadBytes) {
    const tag = encodeVarint(fieldNum * 8 + 2);
    const len = encodeVarint(payloadBytes.length);
    return concatBytes([tag, len, payloadBytes]);
  }

  function concatBytes(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], offset);
      offset += chunks[i].length;
    }
    return out;
  }

  function parseFields(buf) {
    const fields = [];
    let pos = 0;
    const n = buf.length;
    while (pos < n) {
      const start = pos;
      const t = readVarint(buf, pos);
      pos = t.pos;
      const wt = t.val % 8;
      const fn = Math.floor(t.val / 8);
      let val;
      if (wt === 0) {
        const v = readVarint(buf, pos);
        val = v.val;
        pos = v.pos;
      } else if (wt === 1) {
        val = buf.subarray(pos, pos + 8);
        pos += 8;
      } else if (wt === 2) {
        const l = readVarint(buf, pos);
        pos = l.pos;
        val = buf.subarray(pos, pos + l.val);
        pos += l.val;
      } else if (wt === 5) {
        val = buf.subarray(pos, pos + 4);
        pos += 4;
      } else {
        throw new Error("Unsupported wireType " + wt + " at " + start);
      }
      fields.push({ fn, wt, val, raw: buf.subarray(start, pos) });
    }
    return fields;
  }

  function getFirst(fields, fn) {
    for (let i = 0; i < fields.length; i++) {
      if (fields[i].fn === fn) return fields[i].val;
    }
    return null;
  }

  function asciiIncludes(buf, needle) {
    const nLen = needle.length;
    if (buf.length < nLen) return false;
    const first = needle.charCodeAt(0);
    const limit = buf.length - nLen;
    for (let i = 0; i <= limit; i++) {
      if (buf[i] === first) {
        let match = true;
        for (let j = 1; j < nLen; j++) {
          if (buf[i + j] !== needle.charCodeAt(j)) {
            match = false;
            break;
          }
        }
        if (match) return true;
      }
    }
    return false;
  }

  // -------- 内置信息流空壳与重复分割线清洗（仅在确保非空前提下生效） --------
  const AD_SIGNATURES = [
    "ad_slot",
    "pagead",
    "statement_banner.eml",
    "brand_video_shelf.eml",
    "product_carousel.eml",
    "promoted_video",
    "compact_promoted_item",
    "search_ad_with_description.eml",
  ];

  function isCellDividerItem(itemRawVal) {
    return itemRawVal.length < 1800 && asciiIncludes(itemRawVal, "cell_divider.eml");
  }

  function isEmptyOrAdItemSection(itemVal) {
    for (let i = 0; i < AD_SIGNATURES.length; i++) {
      if (asciiIncludes(itemVal, AD_SIGNATURES[i])) return true;
    }
    try {
      const outer = parseFields(itemVal);
      if (outer.length > 0 && outer[0].fn === 50195462 && outer[0].wt === 2) {
        const inner = parseFields(outer[0].val);
        const hasContent = inner.some((f) => f.fn === 1);
        if (!hasContent) return true;
      }
    } catch (_) {}
    return false;
  }

  function cleanSectionListItems(slrFields) {
    const out = [];
    let prevWasDivider = true;
    let keptVideoItems = 0;
    for (let i = 0; i < slrFields.length; i++) {
      const f = slrFields[i];
      if (f.fn !== 1 || f.wt !== 2) {
        out.push(f);
        continue;
      }
      if (isEmptyOrAdItemSection(f.val)) {
        continue;
      }
      const isDiv = isCellDividerItem(f.val);
      if (isDiv && prevWasDivider) {
        continue;
      }
      if (!isDiv) keptVideoItems++;
      prevWasDivider = isDiv;
      out.push(f);
    }
    // 防御式保护：如果过滤后没有任何视频项，原样返回不修改，绝不造成空列表黑屏
    return keptVideoItems > 0 ? out : slrFields;
  }

  // -------- 解析胶囊元数据（保留原始 rawField 字节切片不做任何内部篡改！） --------
  function parseChipItem(fieldObj) {
    const outer = parseFields(fieldObj.val);
    if (outer.length === 0 || outer[0].fn !== 91394224 || outer[0].wt !== 2) {
      return null;
    }
    const cFields = parseFields(outer[0].val);
    let title = "";
    let hasNav = false;
    let filterType = "";

    for (let i = 0; i < cFields.length; i++) {
      const cf = cFields[i];
      if (cf.fn === 2 && cf.wt === 2) {
        try {
          const fsFields = parseFields(cf.val);
          const run = getFirst(fsFields, 1);
          const simple = getFirst(fsFields, 4);
          if (run) {
            const txt = getFirst(parseFields(run), 1);
            if (txt) title = decodeUtf8(txt);
          } else if (simple) {
            title = decodeUtf8(simple);
          }
        } catch (_) {}
      } else if (cf.fn === 3 && cf.wt === 2) {
        hasNav = true;
      } else if (cf.fn === 15 && cf.wt === 2) {
        filterType = decodeUtf8(cf.val);
      }
    }

    const lowerTitle = title.trim().toLowerCase();
    const isNewToYou =
      filterType === "ATTRIBUTE_FILTER_TYPE_EXPLORE" ||
      lowerTitle === "new to you" ||
      lowerTitle === "全新推荐" ||
      lowerTitle === "发现新内容" ||
      lowerTitle === "最新推薦";

    const isAll =
      (!hasNav && !isNewToYou) ||
      lowerTitle === "all" ||
      lowerTitle === "全部";

    return {
      rawField: fieldObj.raw, // 100% 原始二进制切片，零内部修改！
      title,
      lowerTitle,
      isNewToYou,
      isAll,
    };
  }

  function transformChipBar(chipbarBytes) {
    const cbFields = parseFields(chipbarBytes);
    const leadingItems = [];
    const chips = [];
    const trailingItems = [];
    const tailMetaFields = [];
    let seenAnyChip = false;

    for (let i = 0; i < cbFields.length; i++) {
      const f = cbFields[i];
      if (f.fn !== 1 || f.wt !== 2) {
        tailMetaFields.push(f.raw);
        continue;
      }
      const sub = parseFields(f.val);
      const innerFn = sub.length > 0 ? sub[0].fn : 0;

      if (innerFn === 91394224) {
        seenAnyChip = true;
        const parsed = parseChipItem(f);
        if (parsed) chips.push(parsed);
      } else if (!seenAnyChip) {
        if (!CFG.hideCompass) {
          leadingItems.push(f.raw);
        }
      } else {
        if (!(CFG.hideFeedback && innerFn === 65153809)) {
          trailingItems.push(f.raw);
        }
      }
    }

    if (chips.length === 0) {
      return { modified: false, bytes: chipbarBytes };
    }

    const ntyChip = chips.find((c) => c.isNewToYou) || null;
    const allChip = chips.find((c) => c.isAll) || null;

    const pinnedBuckets = CFG.pinKeywords.map(() => []);
    const normalChips = [];

    for (let i = 0; i < chips.length; i++) {
      const c = chips[i];
      if (c === allChip) continue;
      if (c === ntyChip && CFG.ntyPos !== "keep") continue;

      if (c !== ntyChip && CFG.hideKeywords.some((kw) => c.lowerTitle.includes(kw))) {
        continue;
      }

      let pinnedIdx = -1;
      if (c !== ntyChip) {
        for (let k = 0; k < CFG.pinKeywords.length; k++) {
          if (c.lowerTitle.includes(CFG.pinKeywords[k])) {
            pinnedIdx = k;
            break;
          }
        }
      }

      if (pinnedIdx >= 0) {
        pinnedBuckets[pinnedIdx].push(c);
      } else if (!CFG.coreOnly || c === ntyChip) {
        normalChips.push(c);
      }
    }

    const orderedChips = [];
    if (CFG.ntyPos === "first") {
      if (ntyChip) orderedChips.push(ntyChip);
      if (allChip) orderedChips.push(allChip);
    } else if (CFG.ntyPos === "second") {
      if (allChip) orderedChips.push(allChip);
      if (ntyChip) orderedChips.push(ntyChip);
    } else {
      if (allChip) orderedChips.push(allChip);
    }

    for (let k = 0; k < pinnedBuckets.length; k++) {
      for (const pc of pinnedBuckets[k]) orderedChips.push(pc);
    }
    for (const nc of normalChips) {
      orderedChips.push(nc);
    }

    // 全部使用原封不动的 rawField 字节切片拼接
    const outChunks = [...leadingItems];
    for (let i = 0; i < orderedChips.length; i++) {
      outChunks.push(orderedChips[i].rawField);
    }
    for (const t of trailingItems) outChunks.push(t);
    for (const m of tailMetaFields) outChunks.push(m);

    return {
      modified: true,
      bytes: concatBytes(outChunks),
    };
  }

  // -------- 兜底定位：在任意层级搜索首页标签栏 (213380311) --------
  const CHIPBAR_TAG = encodeVarint(213380311 * 8 + 2);
  const FALLBACK_MAX_DEPTH = 24;

  function bytesIncludes(buf, needle) {
    const nLen = needle.length;
    const limit = buf.length - nLen;
    for (let i = 0; i <= limit; i++) {
      if (buf[i] !== needle[0]) continue;
      let ok = true;
      for (let j = 1; j < nLen; j++) {
        if (buf[i + j] !== needle[j]) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
    return false;
  }

  function isHomeChipBar(barBytes) {
    let fields;
    try {
      fields = parseFields(barBytes);
    } catch (_) {
      return false;
    }
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (f.fn !== 1 || f.wt !== 2) continue;
      try {
        const chip = parseChipItem(f);
        if (chip && chip.isNewToYou) return true;
      } catch (_) {}
    }
    return false;
  }

  // 返回从 buf 到标签栏的字段下标路径；找不到返回 null
  function findChipBarPath(buf, depth) {
    if (depth > FALLBACK_MAX_DEPTH || buf.length < 4) return null;
    let fields;
    try {
      fields = parseFields(buf);
    } catch (_) {
      return null;
    }
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (f.wt !== 2 || f.val.length < 4) continue;
      if (f.fn === 213380311 && isHomeChipBar(f.val)) return [i];
      if (!bytesIncludes(f.val, CHIPBAR_TAG)) continue;
      const sub = findChipBarPath(f.val, depth + 1);
      if (sub) return [i].concat(sub);
    }
    return null;
  }

  function rebuildAtPath(buf, path, leafFn) {
    const fields = parseFields(buf);
    const f = fields[path[0]];
    const newVal = path.length === 1 ? leafFn(f.val) : rebuildAtPath(f.val, path.slice(1), leafFn);
    if (!newVal) return null;
    fields[path[0]] = { raw: encodeLenField(f.fn, newVal) };
    return concatBytes(fields.map((x) => x.raw));
  }

  function patchChipBarAnywhere(bodyBytes) {
    if (!bytesIncludes(bodyBytes, CHIPBAR_TAG)) return null;
    const path = findChipBarPath(bodyBytes, 0);
    if (!path) return null;
    return rebuildAtPath(bodyBytes, path, (barBytes) => {
      const res = transformChipBar(barBytes);
      return res.modified ? res.bytes : null;
    });
  }

  function processBrowseResponse(bodyBytes) {
    let topFields;
    try {
      topFields = parseFields(bodyBytes);
    } catch (e) {
      log("Top-level parse failed:", String(e));
      return { bytes: bodyBytes, changed: false };
    }

    let barFound = false;
    // 定位首页首屏 SectionListRenderer (BrowseResponse.9 -> 58173949 -> 1 -> 58174010 -> 4 -> 49399797 -> 6 -> 213380311)
    const f9Idx = topFields.findIndex((f) => f.fn === 9 && f.wt === 2);
    if (f9Idx >= 0) {
      try {
        const f9Fields = parseFields(topFields[f9Idx].val);
        const scbrIdx = f9Fields.findIndex((f) => f.fn === 58173949 && f.wt === 2);
        if (scbrIdx >= 0) {
          const scbrFields = parseFields(f9Fields[scbrIdx].val);
          for (let i = 0; i < scbrFields.length; i++) {
            if (scbrFields[i].fn !== 1 || scbrFields[i].wt !== 2) continue;
            const tsFields = parseFields(scbrFields[i].val);
            const tIdx = tsFields.findIndex((f) => f.fn === 58174010 && f.wt === 2);
            if (tIdx < 0) continue;
            const tFields = parseFields(tsFields[tIdx].val);
            const tabId = getFirst(tFields, 11);
            const cIdx = tFields.findIndex((f) => f.fn === 4 && f.wt === 2);
            if (cIdx < 0) continue;
            const cFields = parseFields(tFields[cIdx].val);
            const sIdx = cFields.findIndex((f) => f.fn === 49399797 && f.wt === 2);
            if (sIdx < 0) continue;
            if (!tabId || decodeUtf8(tabId) === "FEwhat_to_watch") {
              const slrFields = parseFields(cFields[sIdx].val);
              const subMenuIdx = slrFields.findIndex((f) => f.fn === 6 && f.wt === 2);
              if (subMenuIdx >= 0) {
                const subMenuFields = parseFields(slrFields[subMenuIdx].val);
                const chipBarIdx = subMenuFields.findIndex((f) => f.fn === 213380311 && f.wt === 2);
                if (chipBarIdx >= 0) {
                  barFound = true;
                  STATUS.bar = "找到但无胶囊";
                  const resChip = transformChipBar(subMenuFields[chipBarIdx].val);
                  if (resChip.modified) {
                    STATUS.bar = "已重排";
                    subMenuFields[chipBarIdx] = { raw: encodeLenField(213380311, resChip.bytes) };
                    const newSubMenuBytes = concatBytes(subMenuFields.map((x) => x.raw));
                    const updatedSlr = cleanSectionListItems(
                      slrFields.map((sf, idx) =>
                        idx === subMenuIdx
                          ? { fn: 6, wt: 2, val: newSubMenuBytes, raw: encodeLenField(6, newSubMenuBytes) }
                          : sf
                      )
                    );
                    cFields[sIdx] = { raw: encodeLenField(49399797, concatBytes(updatedSlr.map((x) => x.raw))) };
                    tFields[cIdx] = { raw: encodeLenField(4, concatBytes(cFields.map((x) => x.raw))) };
                    tsFields[tIdx] = { raw: encodeLenField(58174010, concatBytes(tFields.map((x) => x.raw))) };
                    scbrFields[i] = { raw: encodeLenField(1, concatBytes(tsFields.map((x) => x.raw))) };
                    f9Fields[scbrIdx] = { raw: encodeLenField(58173949, concatBytes(scbrFields.map((x) => x.raw))) };
                    const newF9Raw = encodeLenField(9, concatBytes(f9Fields.map((x) => x.raw)));
                    const outTop = topFields.map((tf, idx) => (idx === f9Idx ? newF9Raw : tf.raw));
                    return { bytes: concatBytes(outTop), changed: true };
                  }
                }
              }
              break;
            }
          }
        }
      } catch (e) {
        log("Home f9 patch error:", String(e));
      }
    }

    // 兜底：固定路径没找到标签栏时（如 iPad 双列布局、YouTube 调整了外层结构），在整份响应里搜索首页标签栏。
    // 只认含 New to you 胶囊的标签栏（该胶囊只在首页出现），避免误改频道页等其他页面的标签。
    if (!barFound) {
      try {
        const res = patchChipBarAnywhere(bodyBytes);
        if (res) {
          STATUS.bar = "已重排(兜底定位)";
          return { bytes: res, changed: true };
        }
      } catch (e) {
        log("Fallback chip bar search error:", String(e));
      }
    }

    // 若是上拉加载或点击胶囊触发的续接响应 (f10.49399797)，仅清理去广告残留的空壳与重复分割线
    const f10Idx = topFields.findIndex((f) => f.fn === 10 && f.wt === 2);
    if (f10Idx >= 0) {
      try {
        const f10Fields = parseFields(topFields[f10Idx].val);
        const slcIdx = f10Fields.findIndex((f) => f.fn === 49399797 && f.wt === 2);
        if (slcIdx >= 0) {
          const origSlc = parseFields(f10Fields[slcIdx].val);
          const cleanedSlc = cleanSectionListItems(origSlc);
          if (cleanedSlc.length !== origSlc.length) {
            STATUS.bar = "续页(已清理空壳)";
            f10Fields[slcIdx] = { raw: encodeLenField(49399797, concatBytes(cleanedSlc.map((x) => x.raw))) };
            const newF10Raw = encodeLenField(10, concatBytes(f10Fields.map((x) => x.raw)));
            const outTop = topFields.map((tf, idx) => (idx === f10Idx ? newF10Raw : tf.raw));
            return { bytes: concatBytes(outTop), changed: true };
          }
        }
      } catch (e) {
        log("Continuation f10 clean error:", String(e));
      }
    }

    return { bytes: bodyBytes, changed: false };
  }

  // -------- 链式执行上游 Maasea youtube.response.js --------
  function getMaaseaCode(cb) {
    if (!CFG.chainMaasea) return cb(null);
    let cachedCode = null;
    let cachedTs = 0;
    try {
      cachedCode = $persistentStore.read(MAASEA_CODE_KEY);
      cachedTs = Number($persistentStore.read(MAASEA_TS_KEY) || "0");
    } catch (_) {}

    const now = Date.now();
    if (cachedCode && cachedCode.length > 1000 && now - cachedTs < MAASEA_TTL_MS) {
      return cb(cachedCode);
    }
    if (typeof $httpClient === "undefined") {
      return cb(cachedCode || null);
    }
    if (cachedCode && cachedCode.length > 1000) {
      $httpClient.get({ url: MAASEA_URL, timeout: 5 }, (err, resp, data) => {
        if (!err && resp && resp.status === 200 && typeof data === "string" && data.length > 1000) {
          $persistentStore.write(data, MAASEA_CODE_KEY);
          $persistentStore.write(String(Date.now()), MAASEA_TS_KEY);
        }
      });
      return cb(cachedCode);
    }
    $httpClient.get({ url: MAASEA_URL, timeout: 4 }, (err, resp, data) => {
      if (!err && resp && resp.status === 200 && typeof data === "string" && data.length > 1000) {
        try {
          $persistentStore.write(data, MAASEA_CODE_KEY);
          $persistentStore.write(String(Date.now()), MAASEA_TS_KEY);
        } catch (_) {}
        return cb(data);
      }
      return cb(null);
    });
  }

  getMaaseaCode((maaseaCode) => {
    const afterMaasea = (maaseaRes) => {
      let maaseaModified = false;
      let candidateBody = initialBody;
      if (maaseaRes && typeof maaseaRes === "object") {
        if (maaseaRes.body instanceof Uint8Array) {
          candidateBody = maaseaRes.body;
          maaseaModified = true;
        } else if (maaseaRes.bodyBytes instanceof Uint8Array) {
          candidateBody = maaseaRes.bodyBytes;
          maaseaModified = true;
        } else if (maaseaRes.bodyBytes instanceof ArrayBuffer) {
          candidateBody = new Uint8Array(maaseaRes.bodyBytes);
          maaseaModified = true;
        }
      }

      if (STATUS.maasea === "未执行" || STATUS.maasea === "执行中") STATUS.maasea = maaseaModified ? "已处理" : "无改动";
      const { bytes, changed } = processBrowseResponse(candidateBody);
      if (changed || maaseaModified) {
        return finish({ body: bytes });
      }
      return finish({});
    };

    if (!maaseaCode) {
      STATUS.maasea = CFG.chainMaasea ? "代码未就绪" : "已关闭";
      return afterMaasea(null);
    }
    STATUS.maasea = "执行中";

    let maaseaHandled = false;
    const maaseaArg = JSON.stringify({
      captionLang: CFG.captionLang,
      blockUpload: CFG.blockUpload,
      blockImmersive: CFG.blockImmersive,
      blockShorts: CFG.blockShorts,
      debug: CFG.debug,
    });

    try {
      const runner = new Function("$done", "$argument", maaseaCode);
      runner((res) => {
        if (maaseaHandled) return;
        maaseaHandled = true;
        afterMaasea(res);
      }, maaseaArg);
    } catch (e) {
      log("Maasea runner error:", String(e));
      STATUS.maasea = "出错跳过";
      if (!maaseaHandled) {
        maaseaHandled = true;
        afterMaasea(null);
      }
    }
  });
})();
