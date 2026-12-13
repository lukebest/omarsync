import QtQuick
import QtQuick.Layouts
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model

Panel {
  id: root
  moduleName: "io.github.lukebest.omarsync"
  manageIpc: false

  property var anchorItem: null
  property var hostWidget: null

  Commons.Translations {
    id: systemStrings
    directory: Qt.resolvedUrl("i18n")
  }

  Commons.WatchedFile {
    id: zhCatalogFile
    path: Model.pathFromUrl(Qt.resolvedUrl("i18n/zh.json"))
  }

  Commons.WatchedFile {
    id: enCatalogFile
    path: Model.pathFromUrl(Qt.resolvedUrl("i18n/en.json"))
  }

  readonly property var zhStrings: systemStrings.parseCatalog(zhCatalogFile.text)
  readonly property var enStrings: systemStrings.parseCatalog(enCatalogFile.text)

  readonly property string languageSetting: {
    var saved = ""
    var settingsObj = root.hostWidget ? root.hostWidget.settings : null
    if (settingsObj && settingsObj.language)
      saved = String(settingsObj.language)
    return (saved === "zh" || saved === "en") ? saved : ""
  }

  readonly property string activeLanguage: {
    if (languageSetting !== "")
      return languageSetting
    return /^zh/i.test(String(systemStrings.language || "")) ? "zh" : "en"
  }

  function tr(key, arg) {
    var text = ""
    if (languageSetting === "zh")
      text = zhStrings[key] || enStrings[key] || key
    else if (languageSetting === "en")
      text = enStrings[key] || key
    else
      text = systemStrings.t(key)
    text = String(text || key)
    if (arg === undefined || arg === null)
      return text
    if (Array.isArray(arg)) {
      for (var i = 0; i < arg.length; i++)
        text = text.replace("%" + (i + 1), String(arg[i]))
      return text
    }
    return text.replace("%1", String(arg))
  }

  readonly property var sync: hostWidget && hostWidget.status ? hostWidget.status : ({})
  readonly property bool statusReady: hostWidget ? hostWidget.statusReady === true : false
  readonly property bool ready: sync.initialized === true && sync.loggedIn === true
  readonly property string trustedCommit: Model.fullCommit(sync.remoteCommit)
  readonly property bool working: hostWidget ? hostWidget.busy === true : false
  readonly property var iconInfo: Model.iconState(sync, problemText())
  readonly property bool conflictsExist: Model.hasConflicts(sync)
  readonly property bool showPushAction: ready && Model.needsPush(sync)
  readonly property bool showApplyAction: ready && Model.needsApply(sync)
  readonly property bool showSetupAction: statusReady && (!ready || sync.miseConnected !== true)
  readonly property bool isAlertStatus: iconInfo.alert === true

  readonly property color dimColor: Qt.darker(root.barForeground, 1.4)
  readonly property string fontFamily: root.bar ? root.bar.fontFamily : Style.font.family
  readonly property string pluginVersion: hostWidget && hostWidget.version ? String(hostWidget.version) : ""
  readonly property color statusCardBorder: isAlertStatus ? Commons.Color.urgent : root.barForeground
  readonly property color statusAccent: isAlertStatus ? Commons.Color.urgent : Commons.Color.accent

  function open() { root.controller.show() }
  function close() { root.controller.hide() }

  function switchPanel(direction) {
    if (root.bar && typeof root.bar.switchPanelFrom === "function")
      return root.bar.switchPanelFrom(root.hostWidget || root, direction)
    return false
  }

  function callHost(name, arg) {
    if (root.hostWidget && typeof root.hostWidget[name] === "function") {
      if (arg !== undefined)
        root.hostWidget[name](arg)
      else
        root.hostWidget[name]()
    }
  }

  function scanOptions() {
    return [
      { "value": "0", "label": root.tr("intervalOff") },
      { "value": "900", "label": root.tr("interval15") },
      { "value": "1800", "label": root.tr("interval30") },
      { "value": "3600", "label": root.tr("intervalHour") },
      { "value": "21600", "label": root.tr("interval6") },
      { "value": "86400", "label": root.tr("interval24") }
    ]
  }

  function problemText() {
    if (root.hostWidget && root.hostWidget.statusError)
      return String(root.hostWidget.statusError)
    if (root.sync && root.sync.error)
      return String(root.sync.error)
    return ""
  }

  function headlineText() {
    if (!root.statusReady)
      return root.tr("checking")
    if (root.working)
      return root.tr("running")
    if (root.sync.initialized !== true)
      return root.tr("notSetUp")
    if (root.conflictsExist)
      return root.tr("conflicts", root.sync.conflicts.length)
    var behind = root.sync.behind || 0
    var ahead = root.sync.ahead || 0
    if (Model.needsPush(root.sync) && behind > 0)
      return root.tr("dirtyAndBehind", behind)
    if (Model.needsPush(root.sync) && (root.sync.dirty === true || (root.sync.unpublishedDotfiles || 0) > 0))
      return root.tr("dirty")
    if (root.sync.firstApply === true && root.trustedCommit !== "")
      return root.tr("firstApplyReady")
    if (behind > 0)
      return root.tr("behind", behind)
    if (ahead > 0)
      return root.tr("ahead", ahead)
    return root.tr("synced")
  }

  function commitBadgeText() {
    var sha = root.trustedCommit
    if (sha === "")
      return ""
    var shortSha = sha.substring(0, 7)
    var fp = root.sync.signerFingerprint ? (" · " + root.sync.signerFingerprint) : ""
    if (root.sync.remoteSigned === true)
      return root.tr("signed", shortSha) + fp
    if (root.sync.firstApply === true)
      return root.tr("firstApply", shortSha) + fp
    if (root.sync.remoteSignature === "untrusted")
      return root.tr("otherKey", shortSha) + fp
    return root.tr("unsignedCommit", shortSha)
  }

  function lastPushText() {
    var push = sync.lastPush || ({})
    var t = push.time ? String(push.time) : ""
    if (t === "")
      return root.tr("noPush")
    var host = push.host ? String(push.host) : root.tr("unknownHost")
    return root.tr("lastPush", [Model.relativeTime(t, root.activeLanguage), host])
  }

  function applyButtonLabel() {
    if (root.working)
      return root.tr("actionApplyWorking")
    if (root.sync.firstApply === true)
      return root.tr("actionApplyFirst")
    if (root.sync.remoteSignature === "untrusted" && root.sync.remoteSigned !== true)
      return root.tr("actionApplyNewKey")
    return root.tr("actionApply")
  }

  function applyTooltip() {
    var tip = "omarsync apply --commit " + root.trustedCommit.substring(0, 7)
    if (root.sync.remoteSigned === true)
      tip += "\n" + Model.plainText(root.tr("signedOk"))
    else if (root.sync.remoteSignature === "untrusted")
      tip += "\n" + Model.plainText(root.tr("untrustedKey"))
    else
      tip += "\n" + Model.plainText(root.tr("unsigned"))
    return tip
  }

  function autoPushDescription() {
    var minutes = root.hostWidget ? root.hostWidget.settingInt("autoPushIntervalMin", 0) : 0
    return minutes > 0 ? root.tr("autoPushOn", minutes) : root.tr("autoPushOff")
  }

  function changedFiles() {
    var files = root.sync.changedFiles
    return files && files.length ? files : []
  }

  function previewFiles() {
    var files = root.changedFiles()
    var out = []
    var limit = Math.min(files.length, 5)
    for (var i = 0; i < limit; i++)
      out.push(String(files[i]))
    return out
  }

  property bool settingsOpen: false
  property bool helpOpen: false

  component ActionCardButton: Column {
    property string label: ""
    property string desc: ""
    property string tooltip: ""
    property bool cardVisible: true
    property bool cardEnabled: true
    property bool recommended: false
    signal triggered()

    width: content.width
    spacing: Style.space(2)
    visible: cardVisible

    Button {
      width: parent.width
      text: label
      enabled: cardEnabled
      opacity: enabled ? 1 : 0.45
      selected: recommended
      bordered: !recommended
      leftAlign: true
      tooltipText: tooltip
      foreground: root.barForeground
      fontFamily: root.fontFamily
      onClicked: triggered()
    }

    Text {
      width: parent.width
      visible: desc !== ""
      text: desc
      textFormat: Text.PlainText
      color: root.dimColor
      font.family: root.fontFamily
      font.pixelSize: Style.font.caption
      wrapMode: Text.WordWrap
      leftPadding: Style.spacing.controlPaddingX
    }
  }

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.hostWidget || root
    bar: root.bar
    open: root.opened
    focusTarget: keyCatcher
    contentWidth: panel.fittedContentWidth(Style.space(340))
    contentHeight: panel.fittedContentHeight(content.implicitHeight)

    PanelKeyCatcher {
      id: keyCatcher
      anchors.fill: parent
      blocked: scanInterval.popupOpen
      onCloseRequested: root.close()
      onTabRequested: function(direction) { root.switchPanel(direction) }

      Column {
        id: content
        width: keyCatcher.width
        spacing: Style.space(8)

        // 1. 顶部 Hero: 动态状态图标 + 标题 + 版本胶囊 + 刷新按钮
        PanelHero {
          width: content.width
          title: "Omarsync"
          detail: root.pluginVersion !== "" ? ("v" + root.pluginVersion) : ""
          meta: (root.sync.loggedIn === true ? (root.sync.user || "GitHub") : root.tr("notLoggedIn"))
                + " · "
                + (root.sync.repo || root.tr("noRepo"))
          foreground: root.barForeground
          fontFamily: root.fontFamily

          iconComponent: Text {
            textFormat: Text.PlainText
            text: root.iconInfo.glyph
            color: root.isAlertStatus ? Commons.Color.urgent : Commons.Color.accent
            font.family: root.fontFamily
            font.pixelSize: Style.font.display
          }

          trailingControl: HeroButton {
            glyph: "\uf021"
            tooltip: Model.plainText(root.working ? root.tr("actionScanWorking") : root.tr("actionScan"))
            fontFamily: root.fontFamily
            onClicked: if (!root.working) root.callHost("refreshStatus")
          }
        }

        // 2. 状态摘要卡片
        BorderSurface {
          width: content.width
          radius: Style.cornerRadius
          color: Util.alpha(root.statusAccent, 0.08)
          borderSpec: Border.controlSpec("normal", root.statusCardBorder, Commons.Color.accent)
          implicitHeight: summaryCol.implicitHeight + Style.space(16)

          Column {
            id: summaryCol
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Style.space(8)
            spacing: Style.space(4)

            Row {
              width: summaryCol.width
              spacing: Style.space(6)

              Rectangle {
                width: Style.space(8)
                height: Style.space(8)
                radius: width / 2
                anchors.verticalCenter: parent.verticalCenter
                color: root.isAlertStatus
                  ? Commons.Color.urgent
                  : (root.ready ? Commons.Color.accent : root.dimColor)
              }

              Text {
                width: summaryCol.width - Style.space(14)
                textFormat: Text.PlainText
                text: root.headlineText()
                color: root.barForeground
                font.family: root.fontFamily
                font.pixelSize: Style.font.body
                font.bold: true
                wrapMode: Text.WordWrap
              }
            }

            Text {
              width: summaryCol.width
              visible: root.commitBadgeText() !== ""
              textFormat: Text.PlainText
              text: root.commitBadgeText()
              color: root.dimColor
              font.family: root.fontFamily
              font.pixelSize: Style.font.caption
              wrapMode: Text.WrapAnywhere
            }

            Text {
              width: summaryCol.width
              textFormat: Text.PlainText
              text: root.lastPushText()
              color: root.dimColor
              font.family: root.fontFamily
              font.pixelSize: Style.font.caption
              wrapMode: Text.WordWrap
            }
          }
        }

        // 3. 错误/冲突告警条(仅异常时出现,直接带日志与体检入口)
        BorderSurface {
          width: content.width
          visible: root.problemText() !== "" || root.conflictsExist
          radius: Style.cornerRadius
          color: Util.alpha(Commons.Color.urgent, 0.12)
          borderSpec: Border.controlSpec("normal", Commons.Color.urgent, Commons.Color.urgent)
          implicitHeight: errorCol.implicitHeight + Style.space(12)

          Column {
            id: errorCol
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Style.space(6)
            spacing: Style.space(6)

            Text {
              width: errorCol.width
              textFormat: Text.PlainText
              text: root.problemText() !== "" ? root.problemText() : root.tr("conflicts", root.conflictsExist ? root.sync.conflicts.length : 0)
              color: Commons.Color.urgent
              font.family: root.fontFamily
              font.pixelSize: Style.font.caption
              wrapMode: Text.WordWrap
            }

            RowLayout {
              width: errorCol.width
              spacing: Style.space(6)

              Button {
                Layout.fillWidth: true
                text: root.tr("toolLog")
                bordered: true
                foreground: root.barForeground
                fontFamily: root.fontFamily
                fontSize: Style.font.caption
                onClicked: root.callHost("viewLog")
              }

              Button {
                Layout.fillWidth: true
                text: root.tr("toolDoctor")
                bordered: true
                foreground: root.barForeground
                fontFamily: root.fontFamily
                fontSize: Style.font.caption
                onClicked: root.callHost("runDoctor")
              }
            }
          }
        }

        // 4. 情景主动作区
        PanelSectionHeader {
          width: content.width
          text: root.tr("sectionActions")
          foreground: root.barForeground
          fontFamily: root.fontFamily
          visible: root.showSetupAction || root.conflictsExist || root.showApplyAction || root.showPushAction
        }

        ActionCardButton {
          label: root.tr("actionSetup")
          desc: root.sync.miseConnected === true ? root.tr("actionSetupReadyDesc") : root.tr("actionSetupNeededDesc")
          tooltip: "omarsync setup"
          cardVisible: root.showSetupAction
          recommended: true
          onTriggered: root.callHost("setup")
        }

        ActionCardButton {
          label: root.tr("actionConflicts")
          desc: root.tr("actionConflictsDesc", root.conflictsExist ? root.sync.conflicts.length : 0)
          tooltip: "omarsync conflicts"
          cardVisible: root.conflictsExist
          recommended: true
          onTriggered: root.callHost("openConflicts")
        }

        ActionCardButton {
          label: root.applyButtonLabel()
          desc: root.tr("actionApplyDesc")
          tooltip: root.applyTooltip()
          cardVisible: root.showApplyAction
          cardEnabled: !root.working
          recommended: !root.conflictsExist
          onTriggered: root.callHost("pullAndApply")
        }

        ActionCardButton {
          label: root.working ? root.tr("actionPushWorking") : root.tr("actionPush")
          desc: root.tr("actionPushDesc")
          tooltip: "omarsync push"
          cardVisible: root.showPushAction
          cardEnabled: !root.working
          recommended: !root.conflictsExist && !root.showApplyAction
          onTriggered: root.callHost("pushNow")
        }

        // 5. 内联改动文件预览卡(点击单文件直接用编辑器打开)
        PanelSectionHeader {
          width: content.width
          text: root.tr("sectionChanges", root.changedFiles().length)
          foreground: root.barForeground
          fontFamily: root.fontFamily
          visible: root.changedFiles().length > 0
        }

        BorderSurface {
          width: content.width
          visible: root.changedFiles().length > 0
          radius: Style.cornerRadius
          color: "transparent"
          borderSpec: Border.controlSpec("normal", root.barForeground, Commons.Color.accent)
          implicitHeight: filesCol.implicitHeight + Style.space(10)

          Column {
            id: filesCol
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Style.space(5)
            spacing: Style.space(2)

            Repeater {
              model: root.previewFiles()

              Button {
                required property string modelData
                width: filesCol.width
                text: modelData
                leftAlign: true
                fontFamily: root.fontFamily
                fontSize: Style.font.caption
                foreground: root.barForeground
                tooltipText: Model.plainText("~/.config / ~/" + modelData)
                onClicked: root.callHost("openFile", modelData)
              }
            }

            Button {
              width: filesCol.width
              text: root.tr("actionOpenAll")
              bordered: true
              foreground: root.barForeground
              fontFamily: root.fontFamily
              fontSize: Style.font.caption
              onClicked: root.callHost("openChanges")
            }
          }
        }

        PanelSeparator { width: content.width; foreground: root.barForeground }

        // 6. 紧凑 2x3 工具网格
        PanelSectionHeader {
          width: content.width
          text: root.tr("sectionTools")
          foreground: root.barForeground
          fontFamily: root.fontFamily
        }

        GridLayout {
          width: content.width
          columns: 2
          columnSpacing: Style.space(6)
          rowSpacing: Style.space(6)

          Button {
            Layout.fillWidth: true
            text: root.tr("toolConfigRepo")
            bordered: true
            enabled: root.sync.repo !== "" && root.sync.repo !== undefined
            opacity: enabled ? 1 : 0.45
            foreground: root.barForeground
            fontFamily: root.fontFamily
            fontSize: Style.font.bodySmall
            tooltipText: Model.plainText(root.sync.repo ? ("github.com/" + root.sync.repo) : "")
            onClicked: root.callHost("openRepo")
          }

          Button {
            Layout.fillWidth: true
            text: root.tr("toolFilesBranch")
            bordered: true
            enabled: root.sync.dotRepo !== "" && root.sync.dotRepo !== undefined
            opacity: enabled ? 1 : 0.45
            foreground: root.barForeground
            fontFamily: root.fontFamily
            fontSize: Style.font.bodySmall
            tooltipText: Model.plainText(root.sync.dotRepo ? ("github.com/" + root.sync.dotRepo + "/tree/dotfiles") : "")
            onClicked: root.callHost("openDotRepo")
          }

          Button {
            Layout.fillWidth: true
            text: root.tr("toolScope")
            bordered: true
            enabled: root.sync.initialized === true
            opacity: enabled ? 1 : 0.45
            foreground: root.barForeground
            fontFamily: root.fontFamily
            fontSize: Style.font.bodySmall
            tooltipText: "~/.config/omarsync/scope"
            onClicked: root.callHost("editScope")
          }

          Button {
            Layout.fillWidth: true
            text: root.tr("toolDoctor")
            bordered: true
            foreground: root.barForeground
            fontFamily: root.fontFamily
            fontSize: Style.font.bodySmall
            tooltipText: "omarsync doctor"
            onClicked: root.callHost("runDoctor")
          }

          Button {
            Layout.fillWidth: true
            text: root.tr("toolLog")
            bordered: true
            foreground: root.barForeground
            fontFamily: root.fontFamily
            fontSize: Style.font.bodySmall
            tooltipText: "~/.local/state/omarsync/last.log"
            onClicked: root.callHost("viewLog")
          }

          Button {
            Layout.fillWidth: true
            text: root.tr("toolConflicts")
            bordered: true
            foreground: root.barForeground
            fontFamily: root.fontFamily
            fontSize: Style.font.bodySmall
            tooltipText: "omarsync conflicts"
            onClicked: root.callHost("openConflicts")
          }
        }

        // 7. 折叠设置与速查指南
        RowLayout {
          width: content.width
          spacing: Style.space(6)

          Button {
            Layout.fillWidth: true
            text: root.settingsOpen ? root.tr("settingsHide") : root.tr("settingsShow")
            selected: root.settingsOpen
            bordered: true
            foreground: root.barForeground
            fontFamily: root.fontFamily
            fontSize: Style.font.bodySmall
            onClicked: root.settingsOpen = !root.settingsOpen
          }

          Button {
            Layout.fillWidth: true
            text: root.helpOpen ? root.tr("helpHide") : root.tr("helpShow")
            selected: root.helpOpen
            bordered: true
            foreground: root.barForeground
            fontFamily: root.fontFamily
            fontSize: Style.font.bodySmall
            onClicked: root.helpOpen = !root.helpOpen
          }
        }

        Column {
          width: content.width
          visible: root.settingsOpen
          spacing: Style.space(6)
          opacity: root.settingsOpen ? 1 : 0
          Behavior on opacity {
            NumberAnimation {
              duration: Style.duration(180)
              easing.type: Easing.Bezier
              easing.bezierCurve: Style.easeOut
            }
          }

          Dropdown {
            id: scanInterval
            width: parent.width
            label: root.tr("scanInterval")
            foreground: root.barForeground
            fontFamily: root.fontFamily
            value: String(root.hostWidget ? root.hostWidget.settingInt("refreshIntervalSec", 3600) : 3600)
            options: root.scanOptions()
            onChanged: function(value) {
              root.callHost("setScanInterval", parseInt(value, 10))
            }
          }

          Toggle {
            width: parent.width
            label: root.tr("autoPush")
            description: root.autoPushDescription()
            checked: root.hostWidget ? root.hostWidget.settingInt("autoPushIntervalMin", 0) > 0 : false
            enabled: root.ready
            foreground: root.barForeground
            fontFamily: root.fontFamily
            onClicked: root.callHost("toggleAutoPush")
          }

          Toggle {
            width: parent.width
            label: root.tr("notify")
            description: root.tr("notifyDesc")
            checked: root.hostWidget ? root.hostWidget.settingBool("notify", true) : true
            foreground: root.barForeground
            fontFamily: root.fontFamily
            onClicked: root.callHost("toggleNotify")
          }

          RowLayout {
            width: parent.width
            spacing: Style.space(6)

            Text {
              Layout.fillWidth: true
              textFormat: Text.PlainText
              text: root.tr("language")
              color: root.barForeground
              font.family: root.fontFamily
              font.pixelSize: Style.font.body
            }

            ButtonGroup {
              focusable: false
              foreground: root.barForeground
              fontFamily: root.fontFamily
              fontSize: Style.font.caption
              value: root.languageSetting
              options: [
                { "value": "", "label": root.tr("langAuto") },
                { "value": "zh", "label": root.tr("langZh") },
                { "value": "en", "label": root.tr("langEn") }
              ]
              onChanged: function(val) {
                root.callHost("setLanguage", val)
              }
            }
          }
        }

        BorderSurface {
          width: content.width
          visible: root.helpOpen
          radius: Style.cornerRadius
          color: "transparent"
          borderSpec: Border.controlSpec("normal", root.barForeground, Commons.Color.accent)
          implicitHeight: helpText.implicitHeight + Style.space(12)

          Text {
            id: helpText
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Style.space(6)
            textFormat: Text.PlainText
            color: root.dimColor
            font.family: root.fontFamily
            font.pixelSize: Style.font.caption
            wrapMode: Text.WordWrap
            lineHeight: 1.3
            text: root.tr("helpBody")
          }
        }
      }
    }
  }
}
