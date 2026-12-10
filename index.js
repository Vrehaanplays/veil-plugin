((() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // plugin/entry.js
  var entry_exports = {};
  __export(entry_exports, {
    default: () => entry_default
  });

  // src/classifier.js
  var DEFAULT_RULES = Object.freeze({
    spoilers: true,
    prefix: "HIDDEN.TEST",
    keywords: [],
    userIds: [],
    guildIds: [],
    channelIds: []
  });
  var reCache = /* @__PURE__ */ new Map();
  function keywordMatches(k, content, lower) {
    if (!k) return false;
    const m = /^\/(.+)\/([a-z]*)$/.exec(k);
    if (!m) return lower.includes(k.toLowerCase());
    let re = reCache.get(k);
    if (re === void 0) {
      try {
        re = new RegExp(m[1], m[2] || "i");
      } catch {
        re = null;
      }
      reCache.set(k, re);
    }
    return !!re && re.test(content);
  }
  var SPOILER_RE = /\|\|[\s\S]+?\|\|/;
  function matchRules(msg, rules2 = DEFAULT_RULES) {
    var _a6, _b2, _c2, _d2, _e, _f, _g, _h, _i;
    const hits = [];
    const content = (_a6 = msg.content) != null ? _a6 : "";
    if (rules2.spoilers) {
      const inText = SPOILER_RE.test(content);
      const inFile = ((_b2 = msg.attachments) != null ? _b2 : []).some((a) => {
        var _a7;
        return /^SPOILER_/i.test((_a7 = a.filename) != null ? _a7 : "");
      });
      if (inText || inFile) hits.push("spoiler");
    }
    if (rules2.prefix && content.trimStart().toUpperCase().startsWith(rules2.prefix.toUpperCase())) {
      hits.push("prefix");
    }
    if ((_c2 = rules2.keywords) == null ? void 0 : _c2.length) {
      const lower = content.toLowerCase();
      if (rules2.keywords.some((k) => keywordMatches(k, content, lower))) hits.push("keyword");
    }
    const scopedOn = !rules2.quietHours || ((_e = (_d2 = rules2.quietHours).active) == null ? void 0 : _e.call(_d2)) !== false;
    if (scopedOn) {
      if ((_g = rules2.userIds) == null ? void 0 : _g.includes((_f = msg.author) == null ? void 0 : _f.id)) hits.push("user");
      if (msg.guildId && ((_h = rules2.guildIds) == null ? void 0 : _h.includes(msg.guildId))) hits.push("guild");
      if ((_i = rules2.channelIds) == null ? void 0 : _i.includes(msg.channelId)) hits.push("channel");
    }
    return hits;
  }
  var isHidden = (msg, rules2) => matchRules(msg, rules2).length > 0;

  // src/session.js
  function createSession({ retainAcrossBackground = false, idleTimeoutMs = 0, now = () => Date.now() } = {}) {
    const state = {
      hiddenMode: false,
      /** true while the privacy cover must be drawn (app-switcher snapshot protection) */
      covered: false,
      retainAcrossBackground,
      idleTimeoutMs,
      lastActivity: now()
    };
    const listeners = /* @__PURE__ */ new Set();
    const emit = () => listeners.forEach((fn) => fn({ ...state }));
    return {
      get state() {
        return { ...state };
      },
      subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      /** Call on any user activity while hidden mode is open. */
      touch() {
        state.lastActivity = now();
      },
      setIdleTimeout(ms) {
        state.idleTimeoutMs = ms;
        emit();
      },
      /** Poll periodically; closes hidden mode after idleTimeoutMs of no activity. */
      checkIdle() {
        if (state.hiddenMode && state.idleTimeoutMs > 0 && now() - state.lastActivity >= state.idleTimeoutMs) {
          state.hiddenMode = false;
          emit();
          return true;
        }
        return false;
      },
      enterHidden() {
        state.lastActivity = now();
        state.hiddenMode = true;
        emit();
      },
      exitHidden() {
        state.hiddenMode = false;
        emit();
      },
      setRetainAcrossBackground(value) {
        state.retainAcrossBackground = !!value;
        emit();
      },
      /** @param {'launch'|'inactive'|'background'|'active'} type */
      onAppEvent(type) {
        switch (type) {
          case "launch":
            state.hiddenMode = false;
            state.covered = false;
            break;
          case "inactive":
            state.covered = state.hiddenMode;
            break;
          case "background":
            state.covered = state.hiddenMode;
            if (!state.retainAcrossBackground) state.hiddenMode = false;
            break;
          case "active":
            state.covered = false;
            break;
          default:
            throw new Error(`unknown app event: ${type}`);
        }
        emit();
      }
    };
  }

  // src/bulkLeave.js
  var sleepReal = (ms) => new Promise((r) => setTimeout(r, ms));
  function createBulkLeave({ api, delayMs = 1200, maxRetries = 3, sleep = sleepReal, ownerOf = () => false, onProgress = () => {
  } }) {
    const selected = /* @__PURE__ */ new Set();
    let cancelled = false;
    async function leaveWithRetry(id) {
      var _a6;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const r = await api.leaveGuild(id);
        if (r.status >= 200 && r.status < 300) return { id, ok: true };
        if (r.status === 429) {
          await sleep(Math.ceil(((_a6 = r.retryAfter) != null ? _a6 : 2) * 1e3));
          continue;
        }
        return { id, ok: false, reason: `http ${r.status}${r.error ? `: ${r.error}` : ""}` };
      }
      return { id, ok: false, reason: "rate limited" };
    }
    return {
      get selected() {
        return [...selected];
      },
      toggle(id) {
        selected.has(id) ? selected.delete(id) : selected.add(id);
      },
      selectAll(ids) {
        ids.forEach((i) => selected.add(i));
      },
      clear() {
        selected.clear();
      },
      cancel() {
        cancelled = true;
      },
      /** Leaves every selected server one at a time, paced to avoid rate limits. */
      async run() {
        cancelled = false;
        const ids = [...selected];
        const results = [];
        for (let i = 0; i < ids.length; i++) {
          if (cancelled) {
            results.push(...ids.slice(i).map((id2) => ({ id: id2, ok: false, reason: "cancelled" })));
            break;
          }
          const id = ids[i];
          const res = ownerOf(id) ? { id, ok: false, reason: "owner" } : await leaveWithRetry(id);
          if (res.ok) selected.delete(id);
          results.push(res);
          onProgress({ done: i + 1, total: ids.length, last: res });
          if (i < ids.length - 1) await sleep(delayMs);
        }
        return results;
      }
    };
  }

  // src/friends.js
  var add = (arr, v) => {
    if (v && !arr.includes(v)) arr.push(v);
  };
  var remove = (arr, v) => {
    const i = arr.indexOf(v);
    if (i >= 0) arr.splice(i, 1);
  };
  function createFriendManager({ api, rules: rules2, onChange = () => {
  } }) {
    const hide = (userId) => {
      add(rules2.userIds, userId);
      add(rules2.channelIds, api.dmChannelOf(userId));
      onChange();
    };
    const unhide = (userId) => {
      remove(rules2.userIds, userId);
      remove(rules2.channelIds, api.dmChannelOf(userId));
      onChange();
    };
    const unfriend = async (userId) => {
      const r = await api.removeFriend(userId);
      return r.status >= 200 && r.status < 300 ? { id: userId, ok: true } : { id: userId, ok: false, reason: `http ${r.status}` };
    };
    return {
      hide,
      unhide,
      unfriend,
      async unfriendAndHide(userId) {
        const res = await unfriend(userId);
        if (res.ok) hide(userId);
        return res;
      },
      /** Apply any single-user action to many people; failures don't stop the batch. */
      async bulk(action, userIds, { delayMs = 800, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
        var _a6;
        const results = [];
        for (let i = 0; i < userIds.length; i++) {
          results.push((_a6 = await this[action](userIds[i])) != null ? _a6 : { id: userIds[i], ok: true });
          if (action !== "hide" && action !== "unhide" && i < userIds.length - 1) await sleep(delayMs);
        }
        return results;
      }
    };
  }

  // src/extras.js
  var fnv = (str) => {
    let h2 = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h2 ^= str.charCodeAt(i);
      h2 = Math.imul(h2, 16777619) >>> 0;
    }
    return h2 >>> 0;
  };
  function hashPin(pin, salt) {
    let v = salt + pin;
    for (let i = 0; i < 2e3; i++) v = fnv(salt + v).toString(36) + salt;
    return fnv(v).toString(36);
  }
  function createLock(store, { maxTries = 5, cooldownMs = 3e4, now = () => Date.now() } = {}) {
    let fails = 0;
    let lockedUntil = 0;
    return {
      hasPin: () => !!store.pinHash,
      setPin(pin) {
        store.pinSalt = Math.random().toString(36).slice(2);
        store.pinHash = hashPin(pin, store.pinSalt);
      },
      clearPin() {
        delete store.pinHash;
        delete store.pinSalt;
      },
      /** @returns {{ok:boolean, locked?:number}} locked = ms remaining when in cooldown */
      verify(pin) {
        if (!store.pinHash) return { ok: true };
        const t = now();
        if (t < lockedUntil) return { ok: false, locked: lockedUntil - t };
        if (hashPin(pin, store.pinSalt) === store.pinHash) {
          fails = 0;
          return { ok: true };
        }
        if (++fails >= maxTries) {
          fails = 0;
          lockedUntil = t + cooldownMs;
          return { ok: false, locked: cooldownMs };
        }
        return { ok: false };
      }
    };
  }
  var exportRules = (rules2) => JSON.stringify({ veil: 1, rules: rules2 }, null, 2);
  function importRules(text, target) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return { ok: false, error: "not valid JSON" };
    }
    const r = data == null ? void 0 : data.rules;
    if ((data == null ? void 0 : data.veil) !== 1 || !r) return { ok: false, error: "not a Veil backup" };
    const list = (v) => Array.isArray(v) ? v.map(String) : [];
    target.spoilers = r.spoilers !== false;
    target.prefix = typeof r.prefix === "string" ? r.prefix : null;
    target.keywords = list(r.keywords);
    target.userIds = list(r.userIds);
    target.guildIds = list(r.guildIds);
    target.channelIds = list(r.channelIds);
    return { ok: true };
  }
  function filterGuilds(guilds, { query = "", sort = "name" } = {}) {
    var _a6;
    const q = query.trim().toLowerCase();
    const out = guilds.filter((g) => !q || g.name.toLowerCase().includes(q));
    const by = { name: (a, b) => a.name.localeCompare(b.name), members: (a, b) => {
      var _a7, _b2;
      return ((_a7 = b.memberCount) != null ? _a7 : 0) - ((_b2 = a.memberCount) != null ? _b2 : 0);
    } };
    return out.sort((_a6 = by[sort]) != null ? _a6 : by.name);
  }
  function inQuietHours(window, date = /* @__PURE__ */ new Date()) {
    if (!window) return true;
    const [fh, fm] = window.from.split(":").map(Number);
    const [th, tm] = window.to.split(":").map(Number);
    const mins = date.getHours() * 60 + date.getMinutes();
    const from = fh * 60 + fm;
    const to = th * 60 + tm;
    return from <= to ? mins >= from && mins < to : mins >= from || mins < to;
  }

  // plugin/entry.js
  var { metro, patcher, plugin, ui } = vendetta;
  var { findByProps, findByStoreName, common } = metro;
  var { React, ReactNative: RN } = common;
  var storage = plugin.storage;
  var _a;
  (_a = storage.rules) != null ? _a : storage.rules = { ...DEFAULT_RULES, keywords: [], userIds: [], guildIds: [], channelIds: [] };
  var _a2;
  (_a2 = storage.retain) != null ? _a2 : storage.retain = false;
  var rules = storage.rules;
  var Flux = findByProps("dispatch", "subscribe");
  var MessageActions = findByProps("fetchMessages", "sendMessage");
  var GuildStore = findByStoreName("GuildStore");
  var UserStore = findByStoreName("UserStore");
  var ChannelStore = findByStoreName("ChannelStore");
  var RelationshipStore = findByStoreName("RelationshipStore");
  var Rest = findByProps("getAPIBaseURL", "get");
  var _a3;
  (_a3 = storage.idleMin) != null ? _a3 : storage.idleMin = 0;
  var _a4;
  (_a4 = storage.quiet) != null ? _a4 : storage.quiet = false;
  var QUIET = { from: "22:00", to: "07:00" };
  var rulesView = new Proxy(rules, { get: (t, k) => k === "quietHours" ? storage.quiet ? { active: () => inQuietHours(QUIET) } : void 0 : t[k] });
  var session = createSession({ retainAcrossBackground: storage.retain, idleTimeoutMs: storage.idleMin * 6e4 });
  var lock = createLock(storage);
  function requestHidden() {
    if (!lock.hasPin()) return session.enterHidden();
    RN.Alert.prompt("Hidden mode", "Enter PIN", [
      { text: "Cancel", style: "cancel" },
      { text: "Unlock", onPress: (v) => {
        const r = lock.verify(v != null ? v : "");
        if (r.ok) session.enterHidden();
        else RN.Alert.alert(r.locked ? `Too many tries. Wait ${Math.ceil(r.locked / 1e3)}s` : "Wrong PIN");
      } }
    ], "secure-text");
  }
  function askNewPin(done) {
    RN.Alert.prompt("Set PIN", "Leave empty to remove the PIN", [
      { text: "Cancel", style: "cancel" },
      { text: "Save", onPress: (v) => {
        v ? lock.setPin(v) : lock.clearPin();
        done();
      } }
    ], "secure-text");
  }
  var GuildActions = findByProps("leaveGuild");
  var _a5, _b, _c, _d;
  var restFn = (_d = (_a5 = Rest == null ? void 0 : Rest.del) != null ? _a5 : Rest == null ? void 0 : Rest.delete) != null ? _d : (_c = (_b = findByProps("HTTP")) == null ? void 0 : _b.HTTP) == null ? void 0 : _c.del;
  var del = async (url) => {
    var _a6, _b2, _c2, _d2, _e, _f, _g;
    if (!restFn) return { status: 0, error: "no REST delete function found" };
    try {
      await restFn.call(Rest, { url });
      return { status: 204 };
    } catch (e) {
      return { status: (_c2 = (_b2 = e == null ? void 0 : e.status) != null ? _b2 : (_a6 = e == null ? void 0 : e.body) == null ? void 0 : _a6.status) != null ? _c2 : 500, retryAfter: (_d2 = e == null ? void 0 : e.body) == null ? void 0 : _d2.retry_after, error: (_g = (_f = (_e = e == null ? void 0 : e.body) == null ? void 0 : _e.message) != null ? _f : e == null ? void 0 : e.message) != null ? _g : String(e) };
    }
  };
  var leaveGuild = async (id) => {
    const r = await del(`/users/@me/guilds/${id}`);
    if (r.status === 204 || !(GuildActions == null ? void 0 : GuildActions.leaveGuild)) return r;
    try {
      await GuildActions.leaveGuild(id);
      return { status: 204 };
    } catch {
      return r;
    }
  };
  var me = () => UserStore.getCurrentUser().id;
  var friends = createFriendManager({
    rules,
    api: { removeFriend: (id) => del(`/users/@me/relationships/${id}`), dmChannelOf: (id) => {
      var _a6;
      return (_a6 = ChannelStore.getDMFromUserId(id)) != null ? _a6 : null;
    } },
    onChange: () => reloadOpenChannel()
  });
  var leaver = createBulkLeave({
    api: { leaveGuild },
    ownerOf: (id) => {
      var _a6;
      return ((_a6 = GuildStore.getGuild(id)) == null ? void 0 : _a6.ownerId) === me();
    }
  });
  function reloadOpenChannel() {
    var _a6, _b2;
    const id = (_b2 = (_a6 = findByStoreName("SelectedChannelStore")) == null ? void 0 : _a6.getChannelId) == null ? void 0 : _b2.call(_a6);
    if (!id) return;
    Flux.dispatch({ type: "CLEAR_MESSAGES", channelId: id });
    MessageActions.fetchMessages({ channelId: id, limit: 50 });
  }
  var unpatch = [];
  function install() {
    const filterMsg = (m) => m && !isHidden(toMsg(m), rulesView);
    unpatch.push(patcher.before("dispatch", Flux, ([ev]) => {
      if (session.state.hiddenMode) return;
      if (ev.type === "MESSAGE_CREATE" && ev.message && !filterMsg(ev.message)) ev.type = "VEIL_DROPPED";
      if ((ev.type === "LOAD_MESSAGES_SUCCESS" || ev.type === "LOAD_RECENT_MENTIONS_SUCCESS") && Array.isArray(ev.messages)) ev.messages = ev.messages.filter(filterMsg);
      if (ev.type === "SEARCH_FINISH" && Array.isArray(ev.messages)) ev.messages = ev.messages.map((g) => g.filter(filterMsg)).filter((g) => g.length);
    }));
    let wasHidden = session.state.hiddenMode;
    unpatch.push(session.subscribe((s) => {
      if (s.hiddenMode !== wasHidden) {
        wasHidden = s.hiddenMode;
        reloadOpenChannel();
      }
    }));
    const sub = RN.AppState.addEventListener("change", (st) => session.onAppEvent(st === "active" ? "active" : st === "background" ? "background" : "inactive"));
    unpatch.push(() => sub.remove());
    unpatch.push(patcher.before("dispatch", Flux, ([ev]) => {
      if (session.state.hiddenMode && ev.type !== "VEIL_DROPPED") session.touch();
    }));
    const timer = setInterval(() => session.checkIdle(), 15e3);
    unpatch.push(() => clearInterval(timer));
  }
  function toMsg(m) {
    var _a6, _b2, _c2, _d2, _e, _f, _g, _h;
    return { id: m.id, channelId: (_a6 = m.channel_id) != null ? _a6 : m.channelId, guildId: (_e = (_d2 = m.guild_id) != null ? _d2 : (_c2 = ChannelStore.getChannel((_b2 = m.channel_id) != null ? _b2 : m.channelId)) == null ? void 0 : _c2.guild_id) != null ? _e : null, author: { id: (_f = m.author) == null ? void 0 : _f.id }, content: (_g = m.content) != null ? _g : "", timestamp: m.timestamp, attachments: ((_h = m.attachments) != null ? _h : []).map((a) => ({ filename: a.filename })) };
  }
  var h = React.createElement;
  function Row(label, right, onPress) {
    return h(RN.TouchableOpacity, { onPress, style: { padding: 14, flexDirection: "row", alignItems: "center" } }, h(RN.Text, { style: { flex: 1, color: "#fff" } }, label), right);
  }
  function Btn(t, onPress) {
    return h(RN.TouchableOpacity, { onPress, style: { paddingHorizontal: 8, paddingVertical: 4, backgroundColor: "#4e5058", borderRadius: 6, marginLeft: 6 } }, h(RN.Text, { style: { color: "#fff" } }, t));
  }
  function diagnostics() {
    const parts = {
      "Flux dispatcher": Flux == null ? void 0 : Flux.dispatch,
      "MessageActions.fetchMessages": MessageActions == null ? void 0 : MessageActions.fetchMessages,
      "GuildStore": GuildStore,
      "UserStore": UserStore,
      "ChannelStore": ChannelStore,
      "RelationshipStore": RelationshipStore,
      "REST delete fn": restFn,
      "GuildActions.leaveGuild": GuildActions == null ? void 0 : GuildActions.leaveGuild,
      "SelectedChannelStore": findByStoreName("SelectedChannelStore")
    };
    return Object.entries(parts).map(([k, v]) => `${v ? "OK     " : "MISSING"}  ${k}`);
  }
  function Settings() {
    const [, tick] = React.useReducer((n) => n + 1, 0);
    const [msg, setMsg] = React.useState("");
    const [query, setQuery] = React.useState("");
    const [sort, setSort] = React.useState("name");
    const [backup, setBackup] = React.useState("");
    React.useEffect(() => session.subscribe(tick), []);
    const s = session.state;
    const guilds = filterGuilds(Object.values(GuildStore.getGuilds()).map((g) => {
      var _a6, _b2;
      return { id: g.id, name: g.name, memberCount: (_b2 = (_a6 = g.memberCount) != null ? _a6 : g.approximateMemberCount) != null ? _b2 : 0 };
    }), { query, sort });
    const IDLE = [0, 1, 5, 15];
    const friendIds = RelationshipStore.getFriendIDs();
    const toggleList = (arr, id) => {
      const i = arr.indexOf(id);
      i < 0 ? arr.push(id) : arr.splice(i, 1);
      tick();
      reloadOpenChannel();
    };
    return h(
      RN.ScrollView,
      null,
      Row(s.hiddenMode ? "Exit hidden mode" : "Hidden mode", h(RN.Switch, { value: s.hiddenMode, onValueChange: (v) => v ? requestHidden() : session.exitHidden() })),
      Row(lock.hasPin() ? "PIN lock: on (tap to change)" : "PIN lock: off (tap to set)", null, () => askNewPin(tick)),
      Row(`Auto-close hidden mode when idle: ${storage.idleMin ? storage.idleMin + " min" : "off"}`, null, () => {
        storage.idleMin = IDLE[(IDLE.indexOf(storage.idleMin) + 1) % IDLE.length];
        session.setIdleTimeout(storage.idleMin * 6e4);
        tick();
      }),
      Row("Hide people/servers only 22:00-07:00", h(RN.Switch, { value: storage.quiet, onValueChange: (v) => {
        storage.quiet = v;
        tick();
        reloadOpenChannel();
      } })),
      Row("Keep hidden mode when switching apps", h(RN.Switch, { value: storage.retain, onValueChange: (v) => {
        storage.retain = v;
        session.setRetainAcrossBackground(v);
        tick();
      } })),
      Row("Hide ||spoilers||", h(RN.Switch, { value: rules.spoilers, onValueChange: (v) => {
        rules.spoilers = v;
        tick();
      } })),
      Row(`Hide prefix ${DEFAULT_RULES.prefix}`, h(RN.Switch, { value: !!rules.prefix, onValueChange: (v) => {
        rules.prefix = v ? DEFAULT_RULES.prefix : null;
        tick();
      } })),
      h(RN.TextInput, { defaultValue: rules.keywords.join(", "), placeholder: "Hidden keywords, comma separated (or /regex/)", placeholderTextColor: "#888", style: { color: "#fff", padding: 14 }, onEndEditing: (e) => {
        rules.keywords = e.nativeEvent.text.split(",").map((x) => x.trim()).filter(Boolean);
      } }),
      h(RN.Text, { style: { color: "#999", padding: 14 } }, `SERVERS  (selected ${leaver.selected.length})   ${msg}`),
      h(RN.TextInput, { value: query, onChangeText: setQuery, placeholder: "Search servers", placeholderTextColor: "#888", style: { color: "#fff", paddingHorizontal: 14, paddingBottom: 8 } }),
      h(
        RN.View,
        { style: { flexDirection: "row", paddingHorizontal: 14, paddingBottom: 8 } },
        Btn(`Sort: ${sort}`, () => setSort(sort === "name" ? "members" : "name")),
        Btn("Select all shown", () => {
          leaver.selectAll(guilds.map((g) => g.id));
          tick();
        }),
        Btn("Clear", () => {
          leaver.clear();
          tick();
        })
      ),
      ...guilds.map((g) => Row(g.name, h(
        RN.View,
        { style: { flexDirection: "row" } },
        Btn(rules.guildIds.includes(g.id) ? "Unhide" : "Hide", () => toggleList(rules.guildIds, g.id)),
        Btn(leaver.selected.includes(g.id) ? "\u2611 Leave" : "\u2610 Leave", () => {
          leaver.toggle(g.id);
          tick();
        })
      ))),
      Btn("Leave selected servers", async () => {
        const r = await leaver.run();
        const bad = r.find((x) => !x.ok);
        setMsg(`left ${r.filter((x) => x.ok).length}/${r.length}${bad ? ` \u2014 ${bad.reason}` : ""}`);
      }),
      h(RN.Text, { style: { color: "#999", padding: 14 } }, "FRIENDS"),
      ...friendIds.map((id) => {
        var _a6, _b2;
        return Row((_b2 = (_a6 = UserStore.getUser(id)) == null ? void 0 : _a6.username) != null ? _b2 : id, h(
          RN.View,
          { style: { flexDirection: "row" } },
          Btn(rules.userIds.includes(id) ? "Unhide" : "Hide", () => (rules.userIds.includes(id) ? friends.unhide(id) : friends.hide(id)) || tick()),
          Btn("Unfriend", async () => {
            await friends.unfriend(id);
            tick();
          }),
          Btn("Both", async () => {
            await friends.unfriendAndHide(id);
            tick();
          })
        ));
      }),
      h(RN.Text, { style: { color: "#999", padding: 14 } }, "BACKUP RULES"),
      h(
        RN.View,
        { style: { flexDirection: "row", paddingHorizontal: 14 } },
        Btn("Export (share)", () => RN.Share.share({ message: exportRules(rules) })),
        Btn("Import pasted", () => {
          const r = importRules(backup, rules);
          setMsg(r.ok ? "rules imported" : `import failed: ${r.error}`);
          tick();
          reloadOpenChannel();
        })
      ),
      h(RN.TextInput, { value: backup, onChangeText: setBackup, multiline: true, placeholder: "Paste a backup here to import", placeholderTextColor: "#888", style: { color: "#fff", padding: 14, minHeight: 60 } }),
      h(RN.Text, { style: { color: "#999", padding: 14 } }, "DIAGNOSTICS (send me a screenshot of this)"),
      h(RN.Text, { style: { color: "#fff", paddingHorizontal: 14, paddingBottom: 40, fontFamily: "Menlo" } }, diagnostics().join("\n"))
    );
  }
  var entry_default = {
    onLoad() {
      session.onAppEvent("launch");
      install();
    },
    onUnload() {
      unpatch.forEach((u) => u == null ? void 0 : u());
    },
    settings: Settings
  };
  return __toCommonJS(entry_exports);
})()).default