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
  var SPOILER_RE = /\|\|[\s\S]+?\|\|/;
  function matchRules(msg, rules2 = DEFAULT_RULES) {
    var _a4, _b2, _c2, _d2, _e, _f, _g;
    const hits = [];
    const content = (_a4 = msg.content) != null ? _a4 : "";
    if (rules2.spoilers) {
      const inText = SPOILER_RE.test(content);
      const inFile = ((_b2 = msg.attachments) != null ? _b2 : []).some((a) => {
        var _a5;
        return /^SPOILER_/i.test((_a5 = a.filename) != null ? _a5 : "");
      });
      if (inText || inFile) hits.push("spoiler");
    }
    if (rules2.prefix && content.trimStart().toUpperCase().startsWith(rules2.prefix.toUpperCase())) {
      hits.push("prefix");
    }
    if ((_c2 = rules2.keywords) == null ? void 0 : _c2.length) {
      const lower = content.toLowerCase();
      if (rules2.keywords.some((k) => k && lower.includes(k.toLowerCase()))) hits.push("keyword");
    }
    if ((_e = rules2.userIds) == null ? void 0 : _e.includes((_d2 = msg.author) == null ? void 0 : _d2.id)) hits.push("user");
    if (msg.guildId && ((_f = rules2.guildIds) == null ? void 0 : _f.includes(msg.guildId))) hits.push("guild");
    if ((_g = rules2.channelIds) == null ? void 0 : _g.includes(msg.channelId)) hits.push("channel");
    return hits;
  }
  var isHidden = (msg, rules2) => matchRules(msg, rules2).length > 0;

  // src/session.js
  function createSession({ retainAcrossBackground = false } = {}) {
    const state = {
      hiddenMode: false,
      /** true while the privacy cover must be drawn (app-switcher snapshot protection) */
      covered: false,
      retainAcrossBackground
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
      enterHidden() {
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
      var _a4;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const r = await api.leaveGuild(id);
        if (r.status >= 200 && r.status < 300) return { id, ok: true };
        if (r.status === 429) {
          await sleep(Math.ceil(((_a4 = r.retryAfter) != null ? _a4 : 2) * 1e3));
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
        var _a4;
        const results = [];
        for (let i = 0; i < userIds.length; i++) {
          results.push((_a4 = await this[action](userIds[i])) != null ? _a4 : { id: userIds[i], ok: true });
          if (action !== "hide" && action !== "unhide" && i < userIds.length - 1) await sleep(delayMs);
        }
        return results;
      }
    };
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
  var session = createSession({ retainAcrossBackground: storage.retain });
  var GuildActions = findByProps("leaveGuild");
  var _a3, _b, _c, _d;
  var restFn = (_d = (_a3 = Rest == null ? void 0 : Rest.del) != null ? _a3 : Rest == null ? void 0 : Rest.delete) != null ? _d : (_c = (_b = findByProps("HTTP")) == null ? void 0 : _b.HTTP) == null ? void 0 : _c.del;
  var del = async (url) => {
    var _a4, _b2, _c2, _d2, _e, _f, _g;
    if (!restFn) return { status: 0, error: "no REST delete function found" };
    try {
      await restFn.call(Rest, { url });
      return { status: 204 };
    } catch (e) {
      return { status: (_c2 = (_b2 = e == null ? void 0 : e.status) != null ? _b2 : (_a4 = e == null ? void 0 : e.body) == null ? void 0 : _a4.status) != null ? _c2 : 500, retryAfter: (_d2 = e == null ? void 0 : e.body) == null ? void 0 : _d2.retry_after, error: (_g = (_f = (_e = e == null ? void 0 : e.body) == null ? void 0 : _e.message) != null ? _f : e == null ? void 0 : e.message) != null ? _g : String(e) };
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
      var _a4;
      return (_a4 = ChannelStore.getDMFromUserId(id)) != null ? _a4 : null;
    } },
    onChange: () => reloadOpenChannel()
  });
  var leaver = createBulkLeave({
    api: { leaveGuild },
    ownerOf: (id) => {
      var _a4;
      return ((_a4 = GuildStore.getGuild(id)) == null ? void 0 : _a4.ownerId) === me();
    }
  });
  function reloadOpenChannel() {
    var _a4, _b2;
    const id = (_b2 = (_a4 = findByStoreName("SelectedChannelStore")) == null ? void 0 : _a4.getChannelId) == null ? void 0 : _b2.call(_a4);
    if (!id) return;
    Flux.dispatch({ type: "CLEAR_MESSAGES", channelId: id });
    MessageActions.fetchMessages({ channelId: id, limit: 50 });
  }
  var unpatch = [];
  function install() {
    const filterMsg = (m) => m && !isHidden(toMsg(m), rules);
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
  }
  function toMsg(m) {
    var _a4, _b2, _c2, _d2, _e, _f, _g, _h;
    return { id: m.id, channelId: (_a4 = m.channel_id) != null ? _a4 : m.channelId, guildId: (_e = (_d2 = m.guild_id) != null ? _d2 : (_c2 = ChannelStore.getChannel((_b2 = m.channel_id) != null ? _b2 : m.channelId)) == null ? void 0 : _c2.guild_id) != null ? _e : null, author: { id: (_f = m.author) == null ? void 0 : _f.id }, content: (_g = m.content) != null ? _g : "", timestamp: m.timestamp, attachments: ((_h = m.attachments) != null ? _h : []).map((a) => ({ filename: a.filename })) };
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
    React.useEffect(() => session.subscribe(tick), []);
    const s = session.state;
    const guilds = Object.values(GuildStore.getGuilds());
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
      Row(s.hiddenMode ? "Exit hidden mode" : "Hidden mode", h(RN.Switch, { value: s.hiddenMode, onValueChange: (v) => v ? session.enterHidden() : session.exitHidden() })),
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
      h(RN.TextInput, { defaultValue: rules.keywords.join(", "), placeholder: "Hidden keywords, comma separated", placeholderTextColor: "#888", style: { color: "#fff", padding: 14 }, onEndEditing: (e) => {
        rules.keywords = e.nativeEvent.text.split(",").map((x) => x.trim()).filter(Boolean);
      } }),
      h(RN.Text, { style: { color: "#999", padding: 14 } }, `SERVERS  (selected ${leaver.selected.length})   ${msg}`),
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
        var _a4, _b2;
        return Row((_b2 = (_a4 = UserStore.getUser(id)) == null ? void 0 : _a4.username) != null ? _b2 : id, h(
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