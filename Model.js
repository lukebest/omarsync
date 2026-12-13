.pragma library

function pathFromUrl(url) {
  var value = String(url || "")
  if (value.indexOf("file://") === 0)
    value = value.substring(7)
  try {
    value = decodeURIComponent(value)
  } catch (error) {
    // 格式不合法时保留原路径
  }
  return value
}

/** 净化来自状态文件/远端元数据/外部命令输出的文本,防止富文本标记注入共享 tooltip 或通知 */
function plainText(value, maxLen) {
  var limit = maxLen || 240
  var text = String(value === undefined || value === null ? "" : value)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
  if (text.length > limit)
    return text.substring(0, limit - 1) + "…"
  return text
}

function parseStatus(text) {
  try {
    var data = JSON.parse(String(text || ""))
    if (!data || typeof data !== "object")
      return null
    return data
  } catch (error) {
    return null
  }
}

function shellQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'"
}

function safeRepo(repo) {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(repo || ""))
}

function fullCommit(value) {
  var sha = String(value || "")
  return /^[0-9a-f]{40}$/.test(sha) ? sha : ""
}

function pluginVersion(manifestText) {
  try {
    var data = JSON.parse(String(manifestText || ""))
    var version = data && data.version ? String(data.version) : ""
    if (/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/.test(version))
      return version
  } catch (error) {
    // 非法 JSON 忽略
  }
  return ""
}

function shortCommit(value) {
  var sha = fullCommit(value)
  return sha === "" ? "" : sha.substring(0, 7)
}

function systemLanguage() {
  var name = ""
  try {
    name = Qt.locale().name || ""
  } catch (error) {
    name = ""
  }
  return /^zh/i.test(String(name)) ? "zh" : "en"
}

function hasConflicts(sync) {
  return !!(sync && sync.conflicts && sync.conflicts.length > 0)
}

function needsPush(sync) {
  if (!sync)
    return false
  return sync.dirty === true || (sync.ahead || 0) > 0 || (sync.unpublishedDotfiles || 0) > 0
}

function needsApply(sync) {
  if (!sync || fullCommit(sync.remoteCommit) === "")
    return false
  return (sync.behind || 0) > 0 || sync.firstApply === true || (sync.incomingDotfiles || 0) > 0
}

// 供测试和 BarWidget tooltip 使用的英文简短状态句
function statusSentence(sync, lang) {
  var zh = (lang || systemLanguage()) === "zh"
  if (!sync || sync.initialized !== true)
    return zh ? "还没有设置同步仓库" : "Sync repository is not set up"
  if (hasConflicts(sync))
    return zh ? ("有 " + sync.conflicts.length + " 个同步冲突待解决") : (sync.conflicts.length + " sync conflict(s) need attention")
  if (sync.dirty === true && (sync.behind || 0) > 0)
    return zh ? ("本地有改动，远程还有 " + sync.behind + " 个提交待 apply") : ("Local changes need push; " + sync.behind + " remote commit(s) ready")
  if (sync.dirty === true || (sync.unpublishedDotfiles || 0) > 0)
    return zh ? "本地有改动，点 push 上传" : "Local changes ready to push"
  if (sync.firstApply === true && fullCommit(sync.remoteCommit) !== "")
    return zh ? "远程快照已就绪，点 apply 恢复" : "Remote snapshot ready for first apply"
  if ((sync.behind || 0) > 0)
    return zh ? ("远程有 " + sync.behind + " 个新提交，点 apply 恢复") : (sync.behind + " new remote commit(s) ready to apply")
  if ((sync.ahead || 0) > 0)
    return zh ? (sync.ahead + " 个提交还没上传到远程") : (sync.ahead + " commit(s) not pushed yet")
  return zh ? "一切已同步" : "Everything is in sync"
}

// 状态栏图标规则:红色表示需要用户关注
//   暗云         未初始化/未登录
//   红叹号       上次失败或存在冲突
//   红下箭头     远程有新提交或首次 apply 就绪
//   红上箭头     本地有改动待 push
//   正常云       已同步
function iconState(sync, error) {
  var s = sync || ({})
  if (s.loggedIn !== true || s.initialized !== true)
    return { glyph: "\uf0c2", alert: false, dimmed: true, label: "not set up" }
  if (error || hasConflicts(s))
    return { glyph: "\uf071", alert: true, dimmed: false, label: "attention needed" }
  if (needsApply(s))
    return { glyph: "\uf0ed", alert: true, dimmed: false, label: "apply needed" }
  if (needsPush(s))
    return { glyph: "\uf0ee", alert: true, dimmed: false, label: "push needed" }
  return { glyph: "\uf0c2", alert: false, dimmed: false, label: "up to date" }
}

function relativeTime(iso, lang) {
  var zh = (lang || systemLanguage()) === "zh"
  if (!iso)
    return zh ? "从未" : "never"
  var then = Date.parse(iso)
  if (isNaN(then))
    return plainText(iso, 32)
  var seconds = Math.round((Date.now() - then) / 1000)
  if (seconds < 45)
    return zh ? "刚刚" : "just now"
  if (seconds < 3600) {
    var mins = Math.floor(seconds / 60)
    return zh ? (mins + " 分钟前") : (mins + " min ago")
  }
  if (seconds < 86400) {
    var hrs = Math.floor(seconds / 3600)
    return zh ? (hrs + " 小时前") : (hrs + " hr ago")
  }
  var days = Math.floor(seconds / 86400)
  return zh ? (days + " 天前") : (days + " day(s) ago")
}
