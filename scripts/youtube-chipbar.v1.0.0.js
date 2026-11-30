/**
 * YouTube 首页顶栏标签调控 & 默认 New to you 流 (Surge Binary Protobuf Engine)
 * Version: 1.0.0
 * Author: Hey-sayiwanna
 *
 * 功能概览:
 * 1. 精准解析 YouTube InnerTube 二进制 Protobuf (BrowseRequest / BrowseResponse)，零第三方依赖，零拷贝跳过 2.94MB 模板区。
 * 2. 将 New to you（全新推荐，通过语言无关枚举 ATTRIBUTE_FILTER_TYPE_EXPLORE 识别）置顶到第 1 位（与 All 互换）或第 2 位。
 * 3. 支持自定义置顶关键词、隐藏关键词（如 Watched / 已观看）、精简随机话题标签、隐藏末尾 Send feedback 按钮及左侧指南针图标。
 * 4. 可选开启「默认进入 New to you」：冷启动进入首页时自动使用当次快照令牌拉取 New to you 视频流并高亮选中 New to you 胶囊，点击 All 可随时切回全量流。
 * 5. 与 Maasea Youtube (Music) Enhance 无缝共存：自动缓存并链式调用上游 youtube.response.js 去广告逻辑，同时内置信息流广告空壳与双分割线清理兜底。
 */

(() => {
  "use strict";

  const REAL_DONE = $done;
  const RAW_ARG = typeof $argument !== "undefined" ? $argument : "";
  const SUBREQ_HEADER = "x-yt-chip-subreq";
  const CTX_STORE_KEY = "yt_chip_home_ctx_v1";
  const MAASEA_CODE_KEY = "yt_maasea_resp_code_v1";
  const MAASEA_TS_KEY = "yt_maasea_resp_ts_v1";
  const MAASEA_URL = "https://raw.githubusercontent.com/Maasea/sgmodule/master/Script/Youtube/youtube.response.js";
  const MAASEA_TTL_MS = 24 * 3600 * 1000;

  let doneCalled = false;
  function safeDone(obj) {
    if (doneCalled) return;
    doneCalled = true;
    REAL_DONE(obj || {});
  }

  const safetyTimer = setTimeout(() => {
    safeDone({});
  }, 8800);
  function finish(obj) {
    clearTimeout(safetyTimer);
    safeDone(obj);
  }

  // ---------------- 参数解析 ----------------
  function parseArgs(argStr) {
    const cfg = {
      ntyPos: "first",          // first | second | keep
      defaultNty: true,         // 冷启动默认直接加载 New to you 视频流
      coreOnly: false,          // 仅保留核心标签（New to you / All / 置顶标签）
      pinKeywords: ["recently uploaded", "最新上传"],
      hideKeywords: ["watched", "已观看"],
      hideFeedback: true,       // 隐藏末尾 Send feedback 按钮
      hideCompass: false,       // 隐藏最左侧探索指南针按钮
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
    cfg.defaultNty = toBool(obj.defaultNty, cfg.defaultNty);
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

  // ---------------- UTF-8 / Base64 工具 ----------------
  const utf8Dec = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8", { fatal: false }) : null;
  const utf8Enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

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

  function encodeUtf8(str) {
    if (utf8Enc) return utf8Enc.encode(str);
    const arr = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) arr.push(c);
      else if (c < 0x800) arr.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff) {
        const low = str.charCodeAt(++i);
        c = 0x10000 + (((c & 0x3ff) << 10) | (low & 0x3ff));
        arr.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 0x3f), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      } else {
        arr.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(arr);
  }

  const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function bytesToBase64(u8) {
    let out = "";
    const len = u8.length;
    for (let i = 0; i < len; i += 3) {
      const b0 = u8[i];
      const b1 = i + 1 < len ? u8[i + 1] : 0;
      const b2 = i + 2 < len ? u8[i + 2] : 0;
      out += B64_CHARS[b0 >> 2];
      out += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
      out += i + 1 < len ? B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)] : "=";
      out += i + 2 < len ? B64_CHARS[b2 & 63] : "=";
    }
    return out;
  }

  function base64ToBytes(str) {
    const clean = str.replace(/[^A-Za-z0-9+/]/g, "");
    const len = clean.length;
    const outLen = (len * 3) >> 2;
    const out = new Uint8Array(outLen);
    let p = 0;
    for (let i = 0; i < len; i += 4) {
      const c0 = B64_CHARS.indexOf(clean[i]);
      const c1 = B64_CHARS.indexOf(clean[i + 1]);
      const c2 = i + 2 < len ? B64_CHARS.indexOf(clean[i + 2]) : 0;
      const c3 = i + 3 < len ? B64_CHARS.indexOf(clean[i + 3]) : 0;
      if (p < outLen) out[p++] = (c0 << 2) | (c1 >> 4);
      if (p < outLen) out[p++] = ((c1 & 15) << 4) | (c2 >> 2);
      if (p < outLen) out[p++] = ((c2 & 3) << 6) | c3;
    }
    return out;
  }

  // ---------------- 轻量级 Protobuf Wire 编解码器 ----------------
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

  function encodeTag(fieldNum, wireType) {
    return encodeVarint(fieldNum * 8 + wireType);
  }

  function encodeLenField(fieldNum, payloadBytes) {
    const tag = encodeTag(fieldNum, 2);
    const len = encodeVarint(payloadBytes.length);
    return concatBytes([tag, len, payloadBytes]);
  }

  function encodeVarintField(fieldNum, val) {
    const tag = encodeTag(fieldNum, 0);
    const v = encodeVarint(val);
    return concatBytes([tag, v]);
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

  function isInternalSubreq(headers) {
    if (!headers) return false;
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() === SUBREQ_HEADER && String(headers[k]) === "1") {
        return true;
      }
    }
    return false;
  }

  // =========================================================================
  // 1. HTTP-REQUEST 模式：记录 FEwhat_to_watch 请求上下文，原样放行
  // =========================================================================
  if (typeof $response === "undefined") {
    try {
      if (!CFG.defaultNty || isInternalSubreq($request.headers)) {
        return finish({});
      }
      const reqBody = $request.body;
      if (!(reqBody instanceof Uint8Array) || reqBody.length === 0) {
        return finish({});
      }
      const reqFields = parseFields(reqBody);
      const f2 = getFirst(reqFields, 2);
      const f7 = getFirst(reqFields, 7);
      if (f2 && !f7 && decodeUtf8(f2) === "FEwhat_to_watch") {
        const f1 = getFirst(reqFields, 1);
        if (f1) {
          const cleanHeaders = {};
          const srcHeaders = $request.headers || {};
          for (const hk of Object.keys(srcHeaders)) {
            const lk = hk.toLowerCase();
            if (lk.startsWith(":") || lk === "content-length" || lk === "host" || lk === "accept-encoding") {
              continue;
            }
            cleanHeaders[hk] = srcHeaders[hk];
          }
          cleanHeaders["accept-encoding"] = "gzip";
          cleanHeaders[SUBREQ_HEADER] = "1";
          const payload = JSON.stringify({
            ts: Date.now(),
            url: $request.url,
            headers: cleanHeaders,
            ctxB64: bytesToBase64(f1),
          });
          $persistentStore.write(payload, CTX_STORE_KEY);
          log("Saved FEwhat_to_watch context, bytes=", f1.length);
        }
      }
    } catch (e) {
      log("Request parse error:", String(e));
    }
    return finish({});
  }

  // =========================================================================
  // 2. HTTP-RESPONSE 模式：Maasea 链式去广告 + 顶栏胶囊调控 + 默认流切换
  // =========================================================================
  if (isInternalSubreq($request.headers)) {
    return finish({});
  }
  const initialBody = $response.body;
  if (!(initialBody instanceof Uint8Array) || initialBody.length === 0) {
    return finish({});
  }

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
      prevWasDivider = isDiv;
      out.push(f);
    }
    return out;
  }

  function parseChipItem(fieldObj) {
    const outer = parseFields(fieldObj.val);
    if (outer.length === 0 || outer[0].fn !== 91394224 || outer[0].wt !== 2) {
      return null;
    }
    const chipBytes = outer[0].val;
    const cFields = parseFields(chipBytes);
    let title = "";
    let hasNav = false;
    let isSelected = false;
    let filterType = "";
    let continuationToken = "";

    for (let i = 0; i < cFields.length; i++) {
      const cf = cFields[i];
      if (cf.fn === 2 && cf.wt === 2) {
        try {
          const fsFields = parseFields(cf.val);
          const run = getFirst(fsFields, 1);
          const simple = getFirst(fsFields, 4);
          if (run) {
            const rFields = parseFields(run);
            const txt = getFirst(rFields, 1);
            if (txt) title = decodeUtf8(txt);
          } else if (simple) {
            title = decodeUtf8(simple);
          }
        } catch (_) {}
      } else if (cf.fn === 3 && cf.wt === 2) {
        hasNav = true;
        try {
          const navFields = parseFields(cf.val);
          const reloadCmd = getFirst(navFields, 120837120);
          if (reloadCmd) {
            const rcFields = parseFields(reloadCmd);
            const rc1 = getFirst(rcFields, 1);
            if (rc1) {
              const tokWrap = getFirst(parseFields(rc1), 60487319);
              if (tokWrap) {
                const tokBytes = getFirst(parseFields(tokWrap), 1);
                if (tokBytes) continuationToken = decodeUtf8(tokBytes);
              }
            }
          }
        } catch (_) {}
      } else if (cf.fn === 9 && cf.wt === 0) {
        isSelected = cf.val === 1;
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
      rawField: fieldObj.raw,
      cFields,
      title,
      lowerTitle,
      hasNav,
      isSelected,
      filterType,
      continuationToken,
      isNewToYou,
      isAll,
    };
  }

  function rebuildChipField(chipInfo, opts) {
    const chunks = [];
    let hasF3 = false;
    let wroteF3 = false;

    for (let i = 0; i < chipInfo.cFields.length; i++) {
      const cf = chipInfo.cFields[i];
      if (cf.fn === 3) {
        hasF3 = true;
        chunks.push(cf.raw);
        wroteF3 = true;
        continue;
      }
      if (cf.fn === 9) {
        continue;
      }
      if (!hasF3 && !wroteF3 && opts.injectNavCmd && cf.fn > 3) {
        chunks.push(encodeLenField(3, opts.injectNavCmd));
        wroteF3 = true;
      }
      chunks.push(cf.raw);
    }

    if (!hasF3 && !wroteF3 && opts.injectNavCmd) {
      chunks.push(encodeLenField(3, opts.injectNavCmd));
    }
    const finalSelected = opts.selected !== null && opts.selected !== undefined ? opts.selected : chipInfo.isSelected;
    if (finalSelected) {
      chunks.push(encodeVarintField(9, 1));
    }

    const innerChip = concatBytes(chunks);
    const wrapped91394224 = encodeLenField(91394224, innerChip);
    return encodeLenField(1, wrapped91394224);
  }

  function transformChipBar(chipbarBytes, forceSelectNewToYou) {
    const cbFields = parseFields(chipbarBytes);
    const onDeselectCmd = getFirst(cbFields, 2);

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
      return { modified: false, bytes: chipbarBytes, ntyToken: "" };
    }

    const ntyChip = chips.find((c) => c.isNewToYou) || null;
    const allChip = chips.find((c) => c.isAll) || null;
    const ntyToken = ntyChip ? ntyChip.continuationToken : "";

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

    const allIsFirst = orderedChips.length > 0 && orderedChips[0] === allChip;
    const shouldSelectNty = Boolean(forceSelectNewToYou && ntyChip);

    const outChunks = [...leadingItems];
    for (let i = 0; i < orderedChips.length; i++) {
      const c = orderedChips[i];
      if (c === allChip) {
        const injectCmd = (!allIsFirst || shouldSelectNty) && !c.hasNav && onDeselectCmd ? onDeselectCmd : null;
        const sel = shouldSelectNty ? false : c.isSelected;
        outChunks.push(rebuildChipField(c, { selected: sel, injectNavCmd: injectCmd }));
      } else if (c === ntyChip) {
        const sel = shouldSelectNty ? true : c.isSelected;
        outChunks.push(rebuildChipField(c, { selected: sel, injectNavCmd: null }));
      } else {
        const sel = shouldSelectNty ? false : c.isSelected;
        outChunks.push(rebuildChipField(c, { selected: sel, injectNavCmd: null }));
      }
    }
    for (const t of trailingItems) outChunks.push(t);
    for (const m of tailMetaFields) outChunks.push(m);

    return {
      modified: true,
      bytes: concatBytes(outChunks),
      ntyToken,
    };
  }

  function buildContinuationRequestBytes(ctxBytes, tokenStr) {
    const tokBytes = encodeUtf8(tokenStr);
    return concatBytes([
      encodeLenField(1, ctxBytes),
      encodeLenField(7, tokBytes),
      encodeVarintField(27, 85),
      encodeVarintField(29, 5),
      encodeLenField(33, new Uint8Array([0x12, 0x02, 0x08, 0x02])),
    ]);
  }

  function fetchNewToYouContinuation(tokenStr, cb) {
    if (!CFG.defaultNty || !tokenStr || typeof $httpClient === "undefined") {
      return cb(null);
    }
    let savedRaw = null;
    try {
      savedRaw = $persistentStore.read(CTX_STORE_KEY);
    } catch (_) {}
    if (!savedRaw) {
      log("No cached FEwhat_to_watch context yet, skip cold-start swap");
      return cb(null);
    }
    let saved;
    try {
      saved = JSON.parse(savedRaw);
    } catch (_) {
      return cb(null);
    }
    if (!saved || !saved.ctxB64 || !saved.headers) {
      return cb(null);
    }

    let reqBytes;
    try {
      const ctxBytes = base64ToBytes(saved.ctxB64);
      reqBytes = buildContinuationRequestBytes(ctxBytes, tokenStr);
    } catch (e) {
      log("Build continuation req failed:", String(e));
      return cb(null);
    }

    $httpClient.post(
      {
        url: $request.url || saved.url || "https://youtubei.googleapis.com/youtubei/v1/browse",
        headers: saved.headers,
        body: reqBytes,
        "binary-mode": true,
        timeout: 4,
      },
      (err, resp, data) => {
        if (err || !resp || resp.status !== 200 || !data) {
          log("Continuation subreq failed:", err || (resp && resp.status));
          return cb(null);
        }
        let u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
        if (u8.length > 2 && u8[0] === 0x1f && u8[1] === 0x8b && typeof $utils !== "undefined" && $utils.ungzip) {
          const unzipped = $utils.ungzip(u8);
          if (unzipped) u8 = unzipped;
        }
        try {
          const top = parseFields(u8);
          const f10 = getFirst(top, 10);
          if (!f10) return cb(null);
          const slc = getFirst(parseFields(f10), 49399797);
          if (!slc) return cb(null);
          const slcFields = cleanSectionListItems(parseFields(slc));
          const items = slcFields.filter((f) => f.fn === 1).map((f) => f.raw);
          const conts = slcFields.filter((f) => f.fn === 2).map((f) => f.raw);
          if (items.length === 0) return cb(null);

          const f777Field = top.find((f) => f.fn === 777 && f.wt === 2);
          return cb({
            itemRaws: items,
            contRaws: conts,
            f777Raw: f777Field ? f777Field.raw : null,
          });
        } catch (e) {
          log("Continuation parse error:", String(e));
          return cb(null);
        }
      }
    );
  }

  function processBrowseResponse(bodyBytes, doneCb) {
    let topFields;
    try {
      topFields = parseFields(bodyBytes);
    } catch (e) {
      log("Top-level parse failed:", String(e));
      return doneCb(bodyBytes, false);
    }

    const f9Idx = topFields.findIndex((f) => f.fn === 9 && f.wt === 2);
    if (f9Idx < 0) {
      const f10Idx = topFields.findIndex((f) => f.fn === 10 && f.wt === 2);
      if (f10Idx >= 0) {
        try {
          const f10Fields = parseFields(topFields[f10Idx].val);
          const slcIdx = f10Fields.findIndex((f) => f.fn === 49399797 && f.wt === 2);
          if (slcIdx >= 0) {
            const origSlc = parseFields(f10Fields[slcIdx].val);
            const cleanedSlc = cleanSectionListItems(origSlc);
            if (cleanedSlc.length !== origSlc.length) {
              const newSlcBytes = concatBytes(cleanedSlc.map((x) => x.raw));
              f10Fields[slcIdx] = { raw: encodeLenField(49399797, newSlcBytes) };
              const newF10Bytes = concatBytes(f10Fields.map((x) => x.raw));
              const outTop = topFields.map((x, idx) => (idx === f10Idx ? encodeLenField(10, newF10Bytes) : x.raw));
              return doneCb(concatBytes(outTop), true);
            }
          }
        } catch (_) {}
      }
      return doneCb(bodyBytes, false);
    }

    let f9Fields, scbrIdx, scbrFields, tabSliceIdx, tabSliceFields, tabIdx, tabFields, contentIdx, contentFields, slrIdx, slrFields;
    try {
      f9Fields = parseFields(topFields[f9Idx].val);
      scbrIdx = f9Fields.findIndex((f) => f.fn === 58173949 && f.wt === 2);
      if (scbrIdx < 0) return doneCb(bodyBytes, false);

      scbrFields = parseFields(f9Fields[scbrIdx].val);
      tabSliceIdx = -1;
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
          tabSliceIdx = i;
          tabSliceFields = tsFields;
          tabIdx = tIdx;
          tabFields = tFields;
          contentIdx = cIdx;
          contentFields = cFields;
          slrIdx = sIdx;
          slrFields = parseFields(cFields[sIdx].val);
          break;
        }
      }
      if (tabSliceIdx < 0) return doneCb(bodyBytes, false);
    } catch (e) {
      log("Tab walk error:", String(e));
      return doneCb(bodyBytes, false);
    }

    const subMenuIdx = slrFields.findIndex((f) => f.fn === 6 && f.wt === 2);
    if (subMenuIdx < 0) return doneCb(bodyBytes, false);

    let subMenuFields, chipBarIdx;
    try {
      subMenuFields = parseFields(slrFields[subMenuIdx].val);
      chipBarIdx = subMenuFields.findIndex((f) => f.fn === 213380311 && f.wt === 2);
    } catch (_) {
      return doneCb(bodyBytes, false);
    }
    if (chipBarIdx < 0) return doneCb(bodyBytes, false);

    const initialChipTransform = transformChipBar(subMenuFields[chipBarIdx].val, false);
    if (!initialChipTransform.modified) {
      return doneCb(bodyBytes, false);
    }

    fetchNewToYouContinuation(initialChipTransform.ntyToken, (ntyData) => {
      try {
        const switched = Boolean(ntyData);
        const finalChipBar = switched
          ? transformChipBar(subMenuFields[chipBarIdx].val, true).bytes
          : initialChipTransform.bytes;

        subMenuFields[chipBarIdx] = { raw: encodeLenField(213380311, finalChipBar) };
        const newSubMenuBytes = concatBytes(subMenuFields.map((x) => x.raw));

        let finalSlrChunks = [];
        if (switched) {
          for (const raw1 of ntyData.itemRaws) finalSlrChunks.push(raw1);
          for (const raw2 of ntyData.contRaws) finalSlrChunks.push(raw2);
          for (let i = 0; i < slrFields.length; i++) {
            const sf = slrFields[i];
            if (sf.fn === 1 || sf.fn === 2) continue;
            if (i === subMenuIdx) {
              finalSlrChunks.push(encodeLenField(6, newSubMenuBytes));
            } else {
              finalSlrChunks.push(sf.raw);
            }
          }
        } else {
          const cleaned = cleanSectionListItems(
            slrFields.map((sf, idx) =>
              idx === subMenuIdx ? { fn: 6, wt: 2, val: newSubMenuBytes, raw: encodeLenField(6, newSubMenuBytes) } : sf
            )
          );
          finalSlrChunks = cleaned.map((x) => x.raw);
        }

        const newSlrBytes = concatBytes(finalSlrChunks);
        contentFields[slrIdx] = { raw: encodeLenField(49399797, newSlrBytes) };
        tabFields[contentIdx] = { raw: encodeLenField(4, concatBytes(contentFields.map((x) => x.raw))) };
        tabSliceFields[tabIdx] = { raw: encodeLenField(58174010, concatBytes(tabFields.map((x) => x.raw))) };
        scbrFields[tabSliceIdx] = { raw: encodeLenField(1, concatBytes(tabSliceFields.map((x) => x.raw))) };
        f9Fields[scbrIdx] = { raw: encodeLenField(58173949, concatBytes(scbrFields.map((x) => x.raw))) };
        const newF9Raw = encodeLenField(9, concatBytes(f9Fields.map((x) => x.raw)));

        const outTopChunks = [];
        for (let i = 0; i < topFields.length; i++) {
          if (i === f9Idx) outTopChunks.push(newF9Raw);
          else outTopChunks.push(topFields[i].raw);
        }
        if (switched && ntyData.f777Raw) {
          outTopChunks.push(ntyData.f777Raw);
        }

        return doneCb(concatBytes(outTopChunks), true);
      } catch (e) {
        log("Rebuild error:", String(e));
        return doneCb(bodyBytes, false);
      }
    });
  }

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

  function runPipeline() {
    getMaaseaCode((maaseaCode) => {
      const afterMaasea = (maaseaRes) => {
        const candidateBody =
          maaseaRes && maaseaRes.body instanceof Uint8Array
            ? maaseaRes.body
            : maaseaRes && maaseaRes.bodyBytes instanceof Uint8Array
            ? maaseaRes.bodyBytes
            : initialBody;

        processBrowseResponse(candidateBody, (finalBytes, changed) => {
          if (changed) {
            const outObj = maaseaRes && typeof maaseaRes === "object" ? Object.assign({}, maaseaRes) : {};
            outObj.body = finalBytes;
            delete outObj.bodyBytes;
            return finish(outObj);
          }
          if (maaseaRes && (maaseaRes.body || maaseaRes.bodyBytes)) {
            return finish(maaseaRes);
          }
          return finish({});
        });
      };

      if (!maaseaCode) {
        return afterMaasea(null);
      }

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
        if (!maaseaHandled) {
          maaseaHandled = true;
          afterMaasea(null);
        }
      }
    });
  }

  runPipeline();
})();
