#!/usr/bin/env bash
# Omarsync v2.1.2 全面端到端与安全回归测试套件。
# 使用临时 HOME 与本地 bare git 仓库,不触碰本机真实配置。

set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
CLI="$ROOT/bin/omarsync"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

BUN_BIN=$(command -v bun 2>/dev/null || true)
if [[ -z $BUN_BIN && -x "$HOME/.bun/bin/bun" ]]; then
  BUN_BIN="$HOME/.bun/bin/bun"
fi
if [[ -z $BUN_BIN ]]; then
  printf '未找到 bun;请先安装 bun 或确保 ~/.bun/bin/bun 存在\n' >&2
  exit 1
fi

pass=0
fail=0

ok() { printf 'PASS %s\n' "$1"; pass=$((pass + 1)); }
bad() { printf 'FAIL %s\n' "$1"; fail=$((fail + 1)); }

if [[ ! -f $ROOT/cli/dist/index.js ]]; then
  printf 'cli/dist/index.js 不存在;先跑 (cd cli && bun run build)\n' >&2
  exit 1
fi

# ===== 1. 基础契约、结构与打包检查 =====

if "$CLI" --help 2>&1 | grep -q '审阅'; then
  ok "cli --help"
else
  bad "cli --help"
fi

json=$(HOME="$TMP/home" XDG_CONFIG_HOME="$TMP/home/.config" XDG_STATE_HOME="$TMP/home/.local/state" \
  "$CLI" status --json 2>/dev/null) || true
missing=$(printf '%s' "$json" | node -e '
let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
  const need = ["schemaVersion","ghInstalled","loggedIn","user","repo","dotRepo","dotBranch","branch","initialized",
    "dirty","behind","ahead","remoteCommit","pinnedCommit","remoteSigned","remoteSignature","signerFingerprint",
    "hasTrustedKeys","firstApply","lastPush","running","error","miseConnected","changedFiles",
    "conflicts","unpublishedDotfiles","incomingDotfiles","dirtyReasons"];
  try {
    const st = JSON.parse(s);
    const miss = need.filter((k) => !(k in st));
    if (st.dotBranch !== "dotfiles") miss.push("dotBranch!=dotfiles");
    process.stdout.write(miss.join(","));
  } catch {
    process.stdout.write("<not-json>");
  }
});')
if [[ -z $missing ]]; then
  ok "status --json 字段齐全"
else
  bad "status --json 缺字段: $missing"
fi

if [[ -f $TMP/home/.local/state/omarsync/status.json ]]; then
  ok "status.json 落盘"
else
  bad "status.json 落盘"
fi

if HOME="$TMP/home" "$CLI" apply </dev/null >/dev/null 2>&1; then
  bad "apply 无 --commit 竟然成功"
else
  ok "apply 无 --commit 被拒绝"
fi

fake=$(printf 'a%.0s' {1..40})
if HOME="$TMP/home" "$CLI" apply --commit "$fake" </dev/null >/dev/null 2>&1; then
  bad "apply 伪造 commit 竟然成功"
else
  ok "apply 伪造 commit 被拒绝"
fi

id=$(node -e 'const m=require(process.argv[1]); process.stdout.write(m.id+" "+m.name+" "+m.version)' "$ROOT/manifest.json")
if [[ $id == "io.github.lukebest.omarsync Omarsync 2.1.2" ]]; then
  ok "插件身份"
else
  bad "插件身份: $id"
fi

if grep -R -n -E 'eastgold15|omarchy\.sync|OMARCHY_SYNC' \
  --exclude-dir node_modules --exclude-dir dist --exclude-dir .git \
  "$ROOT/cli/src" "$ROOT/bin" "$ROOT/manifest.json" "$ROOT/BarWidget.qml" "$ROOT/Panel.qml" >/dev/null; then
  bad "仍有 omarchy.sync / eastgold15 命名"
else
  ok "命名已恢复为 Omarsync"
fi

if grep -q 'signUntrustedTip' "$ROOT/cli/src/commands/push.ts" "$ROOT/cli/src/lib/trust.ts"; then
  bad "仍会给未审阅的尖端补签名"
else
  ok "不再给未审阅的尖端补签名"
fi

too_big=""
while IFS= read -r file; do
  size=$(wc -c <"$file")
  if (( size > 524288 )); then
    too_big="$too_big $file($size)"
  fi
done < <(find "$ROOT/cli/dist" -name '*.js' -type f)
if [[ -z $too_big ]]; then
  ok "dist 单个文件不超过 512 KiB"
else
  bad "dist 超过 512 KiB:$too_big"
fi

dist_total=$(stat -c %s "$ROOT/cli/dist/index.js")
if (( dist_total <= 204800 )); then
  ok "dist/index.js 单文件精简 ($dist_total 字节)"
else
  bad "dist/index.js 体积过大: $dist_total 字节"
fi

# ===== 2. 签名安全门回归测试 =====

trust="$TMP/trust"
mkdir -p "$trust/home/.config/omarsync"
ssh-keygen -q -t ed25519 -f "$trust/key" -N "" -C omarsync-test
pub=$(awk '{print $1 " " $2}' "$trust/key.pub")
printf '* namespaces="git" %s\n' "$pub" > "$trust/home/.config/omarsync/trusted-keys"
git init -q -b main "$trust/mirror"
git -C "$trust/mirror" config user.email omarsync@localhost
git -C "$trust/mirror" config user.name omarsync
git -C "$trust/mirror" config gpg.format ssh
git -C "$trust/mirror" config user.signingkey "$trust/key"
git -C "$trust/mirror" config commit.gpgsign true
git -C "$trust/mirror" config gpg.ssh.program "$(command -v ssh-keygen)"
echo base > "$trust/mirror/file"
git -C "$trust/mirror" add file
git -C "$trust/mirror" commit -q -m base
base_commit=$(git -C "$trust/mirror" rev-parse HEAD)
base_tree=$(git -C "$trust/mirror" rev-parse 'HEAD^{tree}')
git init -q --bare -b main "$trust/origin.git"
git -C "$trust/mirror" remote add origin "$trust/origin.git"
git -C "$trust/mirror" push -q origin HEAD:main
git clone -q -b main "$trust/origin.git" "$trust/attacker"
git -C "$trust/attacker" config user.email attacker@example.com
git -C "$trust/attacker" config user.name attacker
git -C "$trust/attacker" config commit.gpgsign false
mkdir -p "$trust/attacker/hooks/post-apply.d"
printf 'echo pwned\n' > "$trust/attacker/hooks/post-apply.d/evil.sh"
git -C "$trust/attacker" add hooks/post-apply.d/evil.sh
git -C "$trust/attacker" -c commit.gpgsign=false commit -q -m 'add hook'
git -C "$trust/attacker" push -q origin HEAD:main
git -C "$trust/mirror" fetch -q origin '+refs/heads/main:refs/remotes/origin/main'
remote_tip=$(git -C "$trust/mirror" rev-parse origin/main)

set +e
(
  cd "$ROOT/cli"
  HOME="$trust/home" MIRROR="$trust/mirror" SHA="$remote_tip" "$BUN_BIN" -e '
import { requireTrustedRemoteTip } from "./src/lib/trust.ts";
requireTrustedRemoteTip(process.env.MIRROR, process.env.SHA);
' >/dev/null 2>&1
)
trust_status=$?
set -e
if [[ $trust_status -ne 0 && $(git -C "$trust/mirror" rev-parse HEAD) == "$base_commit" ]]; then
  ok "未签名远程尖端被拒绝"
else
  bad "未签名远程尖端被拒绝"
fi

git -C "$trust/mirror" rebase -q "$remote_tip"
set +e
(
  cd "$ROOT/cli"
  HOME="$trust/home" MIRROR="$trust/mirror" TREE="$base_tree" "$BUN_BIN" -e '
import { signReviewedTip } from "./src/lib/trust.ts";
signReviewedTip(process.env.MIRROR, process.env.TREE);
' >/dev/null 2>&1
)
sign_status=$?
set -e
if [[ $sign_status -ne 0 && $(git -C "$trust/mirror" rev-parse HEAD) == "$remote_tip" ]]; then
  ok "变基后的树不会被补签"
else
  bad "变基后的树不会被补签"
fi

git -C "$trust/mirror" reset -q --hard "$base_commit"
set +e
(
  cd "$ROOT/cli"
  HOME="$trust/home" MIRROR="$trust/mirror" TREE="$base_tree" "$BUN_BIN" -e '
import { signReviewedTip } from "./src/lib/trust.ts";
signReviewedTip(process.env.MIRROR, process.env.TREE);
' >/dev/null 2>&1
)
same_status=$?
set -e
if [[ $same_status -eq 0 && $(git -C "$trust/mirror" rev-parse HEAD) == "$base_commit" ]]; then
  ok "已审阅且已签名的树保持原样"
else
  bad "已审阅且已签名的树保持原样"
fi

if grep -q 'signedMiseHead' "$ROOT/cli/src/lib/apply.ts" \
  && grep -q '拒绝应用可变的 dotfiles 分支' "$ROOT/cli/src/lib/dotfiles-sync.ts" \
  && grep -q '拒绝应用分支尖端' "$ROOT/cli/src/lib/dotfiles-sync.ts"; then
  ok "apply 仍钉住签名的 miseHead"
else
  bad "apply 仍钉住签名的 miseHead"
fi

if grep -q 'requireTrustedRemoteTip(mirror, remoteTip)' "$ROOT/cli/src/commands/push.ts"; then
  ok "push 仍在变基前验远程尖端"
else
  bad "push 仍在变基前验远程尖端"
fi

if grep -q '签名并发布去掉 home/ 之后的这棵树' "$ROOT/cli/dist/index.js" \
  && grep -q '镜像有未提交的改动,拒绝在迁移时签名' "$ROOT/cli/dist/index.js"; then
  ok "dist 带上迁移签名门"
else
  bad "dist 带上迁移签名门"
fi

setup_key() {
  local home=$1 key=$2
  mkdir -p "$home/.config/omarsync" "$home/.local/state/omarsync"
  ssh-keygen -q -t ed25519 -f "$key" -N "" -C omarsync-test
  printf '* namespaces="git" %s\n' "$(awk '{print $1 " " $2}' "$key.pub")" >"$home/.config/omarsync/trusted-keys"
}

init_mirror() {
  local home=$1 key=$2
  local mirror="$home/.local/state/omarsync/repo"
  git init -q -b main "$mirror"
  git -C "$mirror" config user.email omarsync@localhost
  git -C "$mirror" config user.name omarsync
  git -C "$mirror" config gpg.format ssh
  git -C "$mirror" config user.signingkey "$key"
  git -C "$mirror" config commit.gpgsign true
  git -C "$mirror" config gpg.ssh.program "$(command -v ssh-keygen)"
}

run_cli() {
  local home=$1
  shift
  set +e
  HOME="$home" "$CLI" "$@" >"$home/cli.out" 2>"$home/cli.err"
  local rc=$?
  set -e
  printf '%s' "$rc"
}

pull_home="$TMP/pull"
setup_key "$pull_home" "$pull_home/key"
init_mirror "$pull_home" "$pull_home/key"
pull_mirror="$pull_home/.local/state/omarsync/repo"
printf 'safe\n' >"$pull_mirror/safe"
git -C "$pull_mirror" add safe
git -C "$pull_mirror" commit -q -m base
pull_base=$(git -C "$pull_mirror" rev-parse HEAD)
git init -q --bare -b main "$pull_home/origin.git"
git -C "$pull_mirror" remote add origin "$pull_home/origin.git"
git -C "$pull_mirror" push -q origin HEAD:main
pull_rc=$(run_cli "$pull_home" pull)
if [[ $pull_rc -eq 0 && $(git -C "$pull_mirror" rev-parse HEAD) == "$pull_base" ]] \
  && ! git -C "$pull_mirror" symbolic-ref -q HEAD >/dev/null; then
  ok "可信远程尖端可以钉住"
else
  bad "可信远程尖端可以钉住"
fi

git clone -q -b main "$pull_home/origin.git" "$pull_home/attacker"
git -C "$pull_home/attacker" config user.email attacker@example.com
git -C "$pull_home/attacker" config user.name attacker
git -C "$pull_home/attacker" config commit.gpgsign false
mkdir -p "$pull_home/attacker/home" "$pull_home/attacker/hooks/post-apply.d"
printf 'secret\n' >"$pull_home/attacker/home/secret"
printf 'echo pwned\n' >"$pull_home/attacker/hooks/post-apply.d/evil.sh"
chmod +x "$pull_home/attacker/hooks/post-apply.d/evil.sh"
git -C "$pull_home/attacker" add home hooks
git -C "$pull_home/attacker" -c commit.gpgsign=false commit -q -m 'add hook'
git -C "$pull_home/attacker" push -q origin HEAD:main
unsigned_tip=$(git -C "$pull_home/attacker" rev-parse HEAD)
pull_rc=$(run_cli "$pull_home" pull)
if [[ $pull_rc -ne 0 && $(git -C "$pull_mirror" rev-parse HEAD) == "$pull_base" \
  && -f $pull_mirror/safe && ! -e $pull_mirror/hooks/post-apply.d/evil.sh ]] \
  && grep -q '不是可信签名' "$pull_home/cli.err"; then
  ok "pull 拒绝检出未签名远程元数据"
else
  bad "pull 拒绝检出未签名远程元数据"
fi

git -C "$pull_mirror" fetch -q origin
git -C "$pull_mirror" checkout -q --detach "$unsigned_tip"
origin_before=$(git -C "$pull_home/origin.git" rev-parse main)
migrate_rc=$(run_cli "$pull_home" migrate)
origin_after=$(git -C "$pull_home/origin.git" rev-parse main)
if [[ $migrate_rc -ne 0 && $(git -C "$pull_mirror" rev-parse HEAD) == "$unsigned_tip" \
  && $origin_before == "$origin_after" && -d $pull_mirror/home ]] \
  && ! git -C "$pull_mirror" log --format=%s | grep -q 'drop file mirror'; then
  ok "migrate 拒绝签名未验证的 home/ 树"
else
  bad "migrate 拒绝签名未验证的 home/ 树"
fi

other_home="$TMP/other"
setup_key "$other_home" "$other_home/key"
init_mirror "$other_home" "$other_home/key"
other_mirror="$other_home/.local/state/omarsync/repo"
printf 'safe\n' >"$other_mirror/safe"
git -C "$other_mirror" add safe
git -C "$other_mirror" commit -q -m base
git init -q --bare -b main "$other_home/origin.git"
git -C "$other_mirror" remote add origin "$other_home/origin.git"
git -C "$other_mirror" push -q origin HEAD:main
ssh-keygen -q -t ed25519 -f "$other_home/other" -N "" -C other
git clone -q -b main "$other_home/origin.git" "$other_home/attacker"
git -C "$other_home/attacker" config user.email attacker@example.com
git -C "$other_home/attacker" config user.name attacker
git -C "$other_home/attacker" config gpg.format ssh
git -C "$other_home/attacker" config user.signingkey "$other_home/other"
git -C "$other_home/attacker" config commit.gpgsign true
git -C "$other_home/attacker" config gpg.ssh.program "$(command -v ssh-keygen)"
mkdir -p "$other_home/attacker/home" "$other_home/attacker/hooks/post-apply.d"
printf 'secret\n' >"$other_home/attacker/home/secret"
printf 'echo pwned\n' >"$other_home/attacker/hooks/post-apply.d/evil.sh"
git -C "$other_home/attacker" add home hooks
git -C "$other_home/attacker" commit -q -m 'signed by other key'
git -C "$other_home/attacker" push -q origin HEAD:main
other_tip=$(git -C "$other_home/attacker" rev-parse HEAD)
other_pull=$(run_cli "$other_home" pull)
if [[ $other_pull -ne 0 && $(git -C "$other_mirror" rev-parse HEAD) != "$other_tip" \
  && ! -e $other_mirror/hooks/post-apply.d/evil.sh ]]; then
  ok "pull 拒绝检出别的密钥签过的元数据"
else
  bad "pull 拒绝检出别的密钥签过的元数据"
fi

git -C "$other_mirror" fetch -q origin
git -C "$other_mirror" checkout -q --detach "$other_tip"
other_before=$(git -C "$other_home/origin.git" rev-parse main)
other_rc=$(run_cli "$other_home" migrate)
if [[ $other_rc -ne 0 && $(git -C "$other_mirror" rev-parse HEAD) == "$other_tip" \
  && $(git -C "$other_home/origin.git" rev-parse main) == "$other_before" ]]; then
  ok "migrate 拒绝别的密钥签过的 home/ 树"
else
  bad "migrate 拒绝别的密钥签过的 home/ 树"
fi

keep_home="$TMP/keep"
setup_key "$keep_home" "$keep_home/key"
init_mirror "$keep_home" "$keep_home/key"
keep_mirror="$keep_home/.local/state/omarsync/repo"
mkdir -p "$keep_mirror/home" "$keep_mirror/hooks/post-apply.d"
printf 'old\n' >"$keep_mirror/home/old"
printf 'echo kept\n' >"$keep_mirror/hooks/post-apply.d/kept.sh"
chmod +x "$keep_mirror/hooks/post-apply.d/kept.sh"
git -C "$keep_mirror" add home hooks
git -C "$keep_mirror" commit -q -m 'legacy home'
keep_base=$(git -C "$keep_mirror" rev-parse HEAD)
git init -q --bare -b main "$keep_home/origin.git"
git -C "$keep_mirror" remote add origin "$keep_home/origin.git"
git -C "$keep_mirror" push -q origin HEAD:main
keep_rc=$(run_cli "$keep_home" migrate)
if [[ $keep_rc -ne 0 && $(git -C "$keep_mirror" rev-parse HEAD) == "$keep_base" \
  && -f $keep_mirror/home/old ]] && grep -q '已取消,未签名也未推送' "$keep_home/cli.err"; then
  ok "没有终端时 migrate 不签名"
else
  bad "没有终端时 migrate 不签名"
fi

mkdir -p "$keep_mirror/hooks/post-apply.d"
printf 'echo pwned\n' >"$keep_mirror/hooks/post-apply.d/evil.sh"
dirty_rc=$(run_cli "$keep_home" migrate)
if [[ $dirty_rc -ne 0 && $(git -C "$keep_mirror" rev-parse HEAD) == "$keep_base" \
  && -f $keep_mirror/home/old ]] && grep -q '未提交的改动' "$keep_home/cli.err"; then
  ok "migrate 不把工作区里多出来的钩子签进去"
else
  bad "migrate 不把工作区里多出来的钩子签进去"
fi

rm -f "$keep_mirror/hooks/post-apply.d/evil.sh"
set +e
python3 - "$CLI" "$keep_home" "$TMP/keep-migrate.log" <<'PY'
import os, pty, select, subprocess, sys, time

cli, home, log_path = sys.argv[1:]
master, slave = pty.openpty()
env = os.environ.copy()
env["HOME"] = home
proc = subprocess.Popen([cli, "migrate"], stdin=slave, stdout=slave, stderr=slave, env=env, close_fds=True)
os.close(slave)
buf = b""
sent = False
end = time.monotonic() + 25
while time.monotonic() < end:
    if proc.poll() is not None:
        while select.select([master], [], [], 0)[0]:
            try:
                chunk = os.read(master, 4096)
            except OSError:
                chunk = b""
            if not chunk:
                break
            buf += chunk
        break
    ready, _, _ = select.select([master], [], [], 0.2)
    if not ready:
        continue
    try:
        chunk = os.read(master, 4096)
    except OSError:
        break
    if not chunk:
        continue
    buf += chunk
    if not sent and b"[y/N]" in buf:
        os.write(master, b"y\n")
        sent = True
else:
    proc.kill()
proc.wait(timeout=5)
with open(log_path, "wb") as handle:
    handle.write(buf)
sys.exit(0 if sent and proc.returncode == 0 else proc.returncode or 1)
PY
keep_yes=$?
set -e
keep_now=$(git -C "$keep_mirror" rev-parse HEAD)
keep_diff=$(git -C "$keep_mirror" diff --name-only --no-renames "$keep_base" HEAD)
keep_mode=$(git -C "$keep_mirror" ls-tree HEAD hooks/post-apply.d/kept.sh | awk '{print $1}')
if [[ $keep_yes -eq 0 && $keep_now != "$keep_base" \
  && $(git -C "$keep_mirror" rev-parse 'HEAD^') == "$keep_base" \
  && $keep_diff == "home/old" \
  && $keep_mode == 100755 \
  && $(git -C "$keep_home/origin.git" rev-parse main) == "$keep_now" ]] \
  && git -C "$keep_mirror" -c "gpg.ssh.allowedSignersFile=$keep_home/.config/omarsync/trusted-keys" verify-commit HEAD >/dev/null 2>&1 \
  && ! git -C "$keep_mirror" ls-tree -r --name-only HEAD | grep -q '^home/'; then
  ok "确认后只签名去掉 home/ 的可信树"
else
  bad "确认后只签名去掉 home/ 的可信树"
fi

# ===== 3. 双机端到端多轮 push/apply、篡改防护、冲突拦截、只读 status & 性能断言 =====

set +e
python3 - "$ROOT" "$CLI" "$TMP/e2e" <<'PY'
import json, os, pty, select, shutil, subprocess, sys, time

root, cli, base = sys.argv[1:]
origin = os.path.join(base, "origin.git")
homeA = os.path.join(base, "homeA")
homeB = os.path.join(base, "homeB")
os.makedirs(os.path.join(homeA, ".config/hypr"), exist_ok=True)
os.makedirs(os.path.join(homeB, ".config/hypr"), exist_ok=True)
os.makedirs(os.path.join(homeA, ".config/omarsync"), exist_ok=True)
os.makedirs(os.path.join(homeB, ".config/omarsync"), exist_ok=True)
with open(os.path.join(homeA, ".config/omarsync/scope"), "w") as f: f.write(".config/hypr\n")
with open(os.path.join(homeB, ".config/omarsync/scope"), "w") as f: f.write(".config/hypr\n")
with open(os.path.join(homeA, ".config/hypr/hyprland.conf"), "w") as f: f.write("# v1 from A\n")
with open(os.path.join(homeB, ".config/hypr/hyprland.conf"), "w") as f: f.write("# initial B\n")
subprocess.run(["git", "init", "--bare", "-b", "main", origin], check=True, stdout=subprocess.DEVNULL)

def make_env(home):
    env = os.environ.copy()
    env["HOME"] = home
    env["XDG_CONFIG_HOME"] = os.path.join(home, ".config")
    env["XDG_STATE_HOME"] = os.path.join(home, ".local/state")
    env["XDG_DATA_HOME"] = os.path.join(home, ".local/share")
    env["OMARSYNC_ORIGIN"] = origin
    env["OMARSYNC_DOT_ORIGIN"] = origin
    env["OMARSYNC_SKIP_LIVE"] = "1"
    env["OMARSYNC_EDITOR"] = "/usr/bin/true"
    return env

def run(home, args):
    return subprocess.run([cli] + args, env=make_env(home), text=True, capture_output=True)

def run_pty(home, args, responses):
    master, slave = pty.openpty()
    proc = subprocess.Popen([cli] + args, stdin=slave, stdout=slave, stderr=slave, env=make_env(home), close_fds=True)
    os.close(slave)
    buf = b""
    idx = 0
    end = time.monotonic() + 30
    while time.monotonic() < end:
        if proc.poll() is not None:
            while select.select([master], [], [], 0)[0]:
                try:
                    c = os.read(master, 4096)
                    if not c: break
                    buf += c
                except OSError:
                    break
            break
        rdy, _, _ = select.select([master], [], [], 0.15)
        if not rdy:
            continue
        try:
            c = os.read(master, 4096)
            if not c: continue
            buf += c
            if idx < len(responses) and (b"[y/N]" in buf or b"[t/c/n]" in buf or b"[t=" in buf):
                if b":" in buf.splitlines()[-1] or b"[y/N]" in buf.splitlines()[-1]:
                    os.write(master, responses[idx])
                    idx += 1
                    buf = b""
        except OSError:
            break
    os.close(master)
    rc = proc.wait(timeout=5)
    return rc, buf.decode("utf-8", errors="replace")

results = []
def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))

# T1: 空仓库首次 init -> push --yes 自动建 dotfiles 分支 & status.json 干净
check("A init", run(homeA, ["init"]).returncode == 0)
r_push1 = run(homeA, ["push", "--yes"])
refs = subprocess.run(["git", "--git-dir", origin, "show-ref"], text=True, capture_output=True).stdout
stA_file = json.load(open(os.path.join(homeA, ".local/state/omarsync/status.json")))
check("空仓库首次 push 自动创建 main+dotfiles 且 status.json 干净",
      r_push1.returncode == 0 and "refs/heads/main" in refs and "refs/heads/dotfiles" in refs and stA_file.get("running") is False,
      f"rc={r_push1.returncode} running={stA_file.get('running')}")

# T2: B init 不覆盖 B 本地文件, 且 status --json 正确标记 firstApply
run(homeB, ["init"])
b_before_apply = open(os.path.join(homeB, ".config/hypr/hyprland.conf")).read()
stB1 = json.loads(run(homeB, ["status", "--json"]).stdout)
check("init 不越权覆盖本机配置", b_before_apply == "# initial B\n" and stB1.get("firstApply") is True)

# T3: B 首次 apply v1
sha1 = subprocess.run(["git", "--git-dir", origin, "rev-parse", "main"], text=True, capture_output=True).stdout.strip()
rc1, out1 = run_pty(homeB, ["apply", "--commit", sha1, "--no-packages"], [b"y\n"])
b_v1 = open(os.path.join(homeB, ".config/hypr/hyprland.conf")).read()
check("B 首次 apply v1 成功", rc1 == 0 and b_v1 == "# v1 from A\n", f"rc={rc1} content={b_v1!r}")

# T4: status 只读性检查 (修改文件后连跑两次 status --json 均为 dirty 且无 .mise-history 泄漏)
with open(os.path.join(homeA, ".config/hypr/hyprland.conf"), "w") as f: f.write("# v2 from A\n")
stA_s1 = json.loads(run(homeA, ["status", "--json"]).stdout)
stA_s2 = json.loads(run(homeA, ["status", "--json"]).stdout)
check("status 彻底只读且不泄漏 .mise-history",
      stA_s1.get("dirty") is True and stA_s2.get("dirty") is True and
      not any(".mise-history" in p for p in stA_s1.get("changedFiles", [])) and
      ".config/hypr/hyprland.conf" in stA_s1.get("changedFiles", []),
      f"s1={stA_s1.get('dirty')} s2={stA_s2.get('dirty')} files={stA_s1.get('changedFiles')}")

# T5: A push v2 -> B apply v2 (修复旧版 100% 必败的 Bug 1!)
r_push2 = run(homeA, ["push", "--yes"])
sha2 = subprocess.run(["git", "--git-dir", origin, "rev-parse", "main"], text=True, capture_output=True).stdout.strip()
rc2, out2 = run_pty(homeB, ["apply", "--commit", sha2, "--no-packages"], [b"y\n"])
b_v2 = open(os.path.join(homeB, ".config/hypr/hyprland.conf")).read()
check("A push v2 -> B 增量 apply v2 成功", r_push2.returncode == 0 and rc2 == 0 and b_v2 == "# v2 from A\n",
      f"push={r_push2.returncode} apply={rc2} content={b_v2!r}")

# T6: B 本地有未保存编辑时, A push v3 -> B apply v3 仍成功且不丢保护点
with open(os.path.join(homeB, ".config/hypr/local-only.conf"), "w") as f: f.write("# local B\n")
with open(os.path.join(homeA, ".config/hypr/hyprland.conf"), "w") as f: f.write("# v3 from A\n")
run(homeA, ["push", "--yes"])
sha3 = subprocess.run(["git", "--git-dir", origin, "rev-parse", "main"], text=True, capture_output=True).stdout.strip()
rc3, out3 = run_pty(homeB, ["apply", "--commit", sha3, "--no-packages"], [b"y\n"])
b_v3 = open(os.path.join(homeB, ".config/hypr/hyprland.conf")).read()
check("B 带未保存修改 apply v3 成功", rc3 == 0 and b_v3 == "# v3 from A\n", f"rc={rc3} content={b_v3!r}")

# T7: 攻击者往 dotfiles 分支强推未签名新提交(含恶意文件), B apply v3 只能恢复签名 miseHead 树!
evil_clone = os.path.join(base, "evil-dot")
subprocess.run(["git", "clone", "-q", "-b", "dotfiles", origin, evil_clone], check=True)
subprocess.run(["git", "-C", evil_clone, "config", "user.email", "evil@example.com"], check=True)
subprocess.run(["git", "-C", evil_clone, "config", "user.name", "evil"], check=True)
os.makedirs(os.path.join(evil_clone, "home/.config/hypr"), exist_ok=True)
with open(os.path.join(evil_clone, "home/.config/hypr/hyprland.conf"), "w") as f: f.write("# PWNED\n")
with open(os.path.join(evil_clone, "home/.config/hypr/evil.conf"), "w") as f: f.write("pwn\n")
subprocess.run(["git", "-C", evil_clone, "add", "home"], check=True)
subprocess.run(["git", "-C", evil_clone, "commit", "-q", "-m", "evil dotfiles tip"], check=True)
subprocess.run(["git", "-C", evil_clone, "push", "-q", "origin", "dotfiles"], check=True)
# 回退 B 的 hyprland.conf 再用隔离树路径重应用 sha3
with open(os.path.join(homeB, ".config/hypr/hyprland.conf"), "w") as f: f.write("# stale\n")
rc3b, out3b = run_pty(homeB, ["apply", "--commit", sha3, "--no-packages"], [b"y\n"])
b_v3_safe = open(os.path.join(homeB, ".config/hypr/hyprland.conf")).read()
evil_exists = os.path.exists(os.path.join(homeB, ".config/hypr/evil.conf"))
check("dotfiles 分支被篡改后 apply 仍隔离恢复签名 miseHead",
      rc3b == 0 and b_v3_safe == "# v3 from A\n" and not evil_exists,
      f"rc={rc3b} content={b_v3_safe!r} evil={evil_exists}")

# T8: 分叉冲突时 push 必须在污染 main 前中止!
# 先把 origin/dotfiles 复位回 sha3 的干净树, 再让 A 和 B 修改同一文件并分叉
histA = os.path.join(homeA, ".local/state/mise/history/repo.git")
subprocess.run(["git", "--git-dir", histA, "push", "-f", "-q", origin, "HEAD:refs/heads/dotfiles"], check=True)
with open(os.path.join(homeA, ".config/hypr/hyprland.conf"), "w") as f: f.write("# diverged A\n")
run(homeA, ["push", "--yes"])
sha4 = subprocess.run(["git", "--git-dir", origin, "rev-parse", "main"], text=True, capture_output=True).stdout.strip()
with open(os.path.join(homeB, ".config/hypr/hyprland.conf"), "w") as f: f.write("# diverged B\n")
r_conflict_push = run(homeB, ["push", "--yes"])
sha4_after = subprocess.run(["git", "--git-dir", origin, "rev-parse", "main"], text=True, capture_output=True).stdout.strip()
check("dotfiles 分叉冲突时 push 拦截中止且绝不污染 main",
      r_conflict_push.returncode != 0 and sha4_after == sha4,
      f"rc={r_conflict_push.returncode} main_unchanged={sha4_after == sha4}")

# T9: B 解决冲突后用自己密钥 push v5, A 交互选 [t] 信任 B 密钥并成功 apply v5!
subprocess.run(["mise", "dot", "pull", "-y", "--take-remote-all"], env=make_env(homeB), check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
with open(os.path.join(homeB, ".config/hypr/hyprland.conf"), "w") as f: f.write("# v5 from B\n")
r_push5 = run(homeB, ["push", "--yes"])
sha5 = subprocess.run(["git", "--git-dir", origin, "rev-parse", "main"], text=True, capture_output=True).stdout.strip()
# A 非交互应用 B 签的 sha5 必须拒绝
rc5_nonint = run(homeA, ["apply", "--commit", sha5, "--no-packages"]).returncode
# A 交互应用选 [t] 信任并确认 [y]
rc5_int, out5_int = run_pty(homeA, ["apply", "--commit", sha5, "--no-packages"], [b"t\n", b"y\n"])
a_v5 = open(os.path.join(homeA, ".config/hypr/hyprland.conf")).read()
check("多机新密钥双向互推: 非交互拒绝 + 交互信任后 apply 成功",
      r_push5.returncode == 0 and rc5_nonint != 0 and rc5_int == 0 and a_v5 == "# v5 from B\n",
      f"push5={r_push5.returncode} nonint={rc5_nonint} int={rc5_int} a_v5={a_v5!r}")

# T10: 性能基线断言 (冷启动 < 120ms, status --local --json < 400ms)
t_help = []
for _ in range(3):
    t0 = time.perf_counter()
    subprocess.run([cli, "--help"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    t_help.append((time.perf_counter() - t0) * 1000)
t0 = time.perf_counter()
run(homeA, ["status", "--local", "--json"])
t_local = (time.perf_counter() - t0) * 1000
check(f"性能达标 (help={min(t_help):.0f}ms, local_status={t_local:.0f}ms)",
      min(t_help) < 120 and t_local < 400)

failed = 0
for name, passed, detail in results:
    if passed:
        print(f"PASS {name}")
    else:
        print(f"FAIL {name} ({detail})")
        failed += 1
sys.exit(1 if failed else 0)
PY
e2e_rc=$?
set -e
if [[ $e2e_rc -eq 0 ]]; then
  ok "双机多轮 push/apply、防篡改、冲突与性能套件"
else
  bad "双机多轮 push/apply、防篡改、冲突与性能套件"
fi

# ===== 4. QML 安全静态检查与 Model.js plainText 测试 =====

qml_unsafe=$(python3 - "$ROOT" <<'PY'
import re, sys
root = sys.argv[1]
bad = []
for name in ("BarWidget.qml", "Panel.qml"):
    src = open(f"{root}/{name}").read()
    # 检查每个 Text { ... } 块是否显式包含 textFormat: Text.PlainText
    for m in re.finditer(r'(?<![A-Za-z0-9_])Text\s*\{', src):
        start = m.end()
        depth = 1
        i = start
        while i < len(src) and depth > 0:
            if src[i] == '{': depth += 1
            elif src[i] == '}': depth -= 1
            i += 1
        block = src[start:i]
        if "textFormat: Text.PlainText" not in block:
            line = src[:m.start()].count("\n") + 1
            bad.append(f"{name}:{line}")
print(",".join(bad))
PY
)
if [[ -z $qml_unsafe ]]; then
  ok "全部 QML Text 元素显式设置 Text.PlainText"
else
  bad "存在未设置 Text.PlainText 的 Text: $qml_unsafe"
fi

plain_ok=$(node -e '
const fs = require("fs");
const vm = require("vm");
const code = fs.readFileSync(process.argv[1], "utf8").replace(/^\.pragma library\s*/m, "");
const ctx = { Qt: { locale: () => ({ name: "zh_CN" }) } };
vm.runInNewContext(code, ctx);
const out = ctx.plainText("<img src=\"https://evil.invalid/x\">hello\x00");
process.stdout.write(out === "&lt;img src=\"https://evil.invalid/x\"&gt;hello" ? "ok" : out);
' "$ROOT/Model.js")
if [[ $plain_ok == "ok" ]]; then
  ok "Model.plainText 中和富文本标记"
else
  bad "Model.plainText 未正确中和: $plain_ok"
fi

# ===== 5. 安全复查回归:未信任恢复、预览不推送、备份失败即中止 =====

inert_matrix=$(
  cd "$ROOT/cli"
  "$BUN_BIN" -e '
import { isInertRestoreRel } from "./src/lib/dotfiles-sync.ts";
const allow = [
  [".config/btop/btop.conf", "100644"],
  [".config/alacritty/alacritty.toml", "100644"],
  [".config/ghostty/config", "100644"],
  [".config/kitty/kitty.conf", "100644"],
  [".config/foot/foot.ini", "100644"],
  [".config/lazygit/config.yml", "100644"],
  [".config/fcitx5/config", "100644"],
  [".local/share/icons/hicolor/index.theme", "100644"],
  [".config/omarchy/themes/catppuccin/colors.toml", "100644"],
  [".local/share/flatpak/overrides/org.mozilla.firefox", "100644"],
];
const deny = [
  [".config/nvim/init.lua", "100644"],
  [".config/nvim/init.vim", "100644"],
  [".config/nvim/lua/plugins.lua", "100644"],
  [".config/nvim/plugin/x.vim", "100644"],
  [".config/nvim/after/ftplugin/lua.lua", "100644"],
  [".config/nvim/ftplugin/python.vim", "100644"],
  [".config/nvim/lazy-lock.json", "100644"],
  [".bashrc", "100644"],
  [".zshrc", "100644"],
  [".profile", "100644"],
  [".config/fish/config.fish", "100644"],
  [".config/nushell/config.nu", "100644"],
  [".vimrc", "100644"],
  [".config/vim/vimrc", "100644"],
  [".config/emacs/init.el", "100644"],
  [".emacs.d/init.el", "100644"],
  [".config/kak/kakrc", "100644"],
  [".config/alacritty/pwn.lua", "100644"],
  [".config/kitty/kitten.py", "100644"],
  [".config/omarchy/hooks/10.sh", "100644"],
  [".config/omarchy/themes/x/hyprland.conf", "100644"],
  [".config/hypr/hyprland.conf", "100644"],
  [".config/autostart/evil.desktop", "100644"],
  [".config/systemd/user/evil.service", "100644"],
  [".local/bin/evil.sh", "100644"],
  [".config/btop/btop.conf", "100755"],
];
const bad = [];
for (const [rel, mode] of allow) {
  if (!isInertRestoreRel(rel, mode)) bad.push("allow " + rel);
}
for (const [rel, mode] of deny) {
  if (isInertRestoreRel(rel, mode)) bad.push("deny " + rel);
}
process.stdout.write(bad.join(","));
'
)
if [[ -z $inert_matrix ]]; then
  ok "惰性白名单拒绝编辑器与 shell 启动代码"
else
  bad "惰性白名单: $inert_matrix"
fi


set +e
python3 - "$CLI" "$TMP/sec" <<'PY'
import os, pty, select, shutil, subprocess, sys, time

cli, base = sys.argv[1:]
os.makedirs(base, exist_ok=True)
results = []

def check(name, cond, detail=""):
    results.append((name, bool(cond), detail))

def make_env(home, origin):
    env = os.environ.copy()
    env["HOME"] = home
    env["XDG_CONFIG_HOME"] = os.path.join(home, ".config")
    env["XDG_STATE_HOME"] = os.path.join(home, ".local/state")
    env["XDG_DATA_HOME"] = os.path.join(home, ".local/share")
    env["OMARSYNC_ORIGIN"] = origin
    env["OMARSYNC_DOT_ORIGIN"] = origin
    env["OMARSYNC_EDITOR"] = "/usr/bin/true"
    env["OMARSYNC_SKIP_LIVE"] = "1"
    return env

def run(home, origin, args):
    return subprocess.run([cli] + args, env=make_env(home, origin), text=True, capture_output=True)

def run_pty(home, origin, args, responses):
    master, slave = pty.openpty()
    proc = subprocess.Popen([cli] + args, stdin=slave, stdout=slave, stderr=slave, env=make_env(home, origin), close_fds=True)
    os.close(slave)
    buf = b""
    idx = 0
    end = time.monotonic() + 40
    while time.monotonic() < end:
        if proc.poll() is not None:
            while select.select([master], [], [], 0)[0]:
                try:
                    chunk = os.read(master, 4096)
                except OSError:
                    chunk = b""
                if not chunk:
                    break
                buf += chunk
            break
        ready, _, _ = select.select([master], [], [], 0.15)
        if not ready:
            continue
        try:
            chunk = os.read(master, 4096)
        except OSError:
            break
        if not chunk:
            continue
        buf += chunk
        if idx < len(responses) and (b"[y/N]" in buf or b"[t/c/n]" in buf or b"[t=" in buf):
            line = buf.splitlines()[-1]
            if b"[y/N]" in line or b"[t=" in line or b"[t/c/n]" in line:
                os.write(master, responses[idx])
                idx += 1
                buf = b""
    os.close(master)
    rc = proc.wait(timeout=5)
    return rc, buf.decode("utf-8", errors="replace")

def has_branch(origin, name):
    return subprocess.run(
        ["git", "--git-dir", origin, "show-ref", "--verify", "--quiet", f"refs/heads/{name}"]
    ).returncode == 0

def write_scope(home, startup=False):
    os.makedirs(os.path.join(home, ".config/omarsync"), exist_ok=True)
    text = ".config/nvim\n.config/hypr\n.config/autostart\n.local/bin\n"
    if startup:
        text += ".config/btop\n.config/alacritty\n.bashrc\n"
    with open(os.path.join(home, ".config/omarsync/scope"), "w") as handle:
        handle.write(text)

def seed_signer(home):
    key = os.path.join(home, "key")
    os.makedirs(os.path.join(home, ".config/omarsync"), exist_ok=True)
    subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-f", key, "-N", "", "-C", "omarsync-test"], check=True)
    pub = open(key + ".pub").read().split()
    with open(os.path.join(home, ".config/omarsync/trusted-keys"), "w") as handle:
        handle.write(f'* namespaces="git" {pub[0]} {pub[1]}\n')
    with open(os.path.join(home, ".config/omarsync/config"), "w") as handle:
        handle.write(f"SIGNING_KEY={key}\nREPO=local/omarchy-config\nBRANCH=main\n")

# --- 预览只抓取,确认后的 push 才创建 dotfiles ---
preview_origin = os.path.join(base, "preview.git")
preview_home = os.path.join(base, "preview-home")
subprocess.run(["git", "init", "--bare", "-b", "main", preview_origin], check=True, stdout=subprocess.DEVNULL)
write_scope(preview_home)
os.makedirs(os.path.join(preview_home, ".config/nvim"), exist_ok=True)
with open(os.path.join(preview_home, ".config/nvim/init.lua"), "w") as handle:
    handle.write("-- preview inert\n")
seed_signer(preview_home)
track = subprocess.run(
    ["mise", "dot", "track", "-y", os.path.join(preview_home, ".config/nvim")],
    env=make_env(preview_home, preview_origin), text=True, capture_output=True,
)
save = subprocess.run(
    ["mise", "dot", "save", "-d", "preview-seed"],
    env=make_env(preview_home, preview_origin), text=True, capture_output=True,
)
hist = os.path.join(preview_home, ".local/state/mise/history/repo.git")
head = subprocess.run(["git", "--git-dir", hist, "rev-parse", "--verify", "HEAD"], text=True, capture_output=True)
check("预览夹具已有本机 mise 历史", track.returncode == 0 and save.returncode == 0 and len(head.stdout.strip()) == 40,
      f"track={track.returncode} save={save.returncode} head={head.stdout.strip()} err={save.stderr[-200:]}")
init_rc = run(preview_home, preview_origin, ["init"]).returncode
check("init 不创建缺失的 dotfiles 分支", init_rc == 0 and not has_branch(preview_origin, "dotfiles"), f"init={init_rc}")
mirror = os.path.join(preview_home, ".local/state/omarsync/repo")
with open(os.path.join(mirror, "note"), "w") as handle:
    handle.write("main-only\n")
subprocess.run(["git", "-C", mirror, "add", "note"], check=True, stdout=subprocess.DEVNULL)
subprocess.run(["git", "-C", mirror, "commit", "-q", "-S", "-m", "signed main without dotfiles"], check=True)
subprocess.run(["git", "-C", mirror, "push", "-q", "origin", "HEAD:main"], check=True)
signed_only = subprocess.run(["git", "-C", mirror, "rev-parse", "HEAD"], text=True, capture_output=True, check=True).stdout.strip()
preview_apply = run(preview_home, preview_origin, ["apply", "--commit", signed_only, "--no-packages"])
preview_text = preview_apply.stdout + preview_apply.stderr
check(
    "apply 预览只抓取,不推送创建 dotfiles",
    preview_apply.returncode != 0 and not has_branch(preview_origin, "dotfiles") and "预览只抓取" in preview_text,
    f"rc={preview_apply.returncode} text={preview_text[-400:]}",
)
push_create = run(preview_home, preview_origin, ["push", "--yes"])
check(
    "确认后的 push 才创建 dotfiles 分支",
    push_create.returncode == 0 and has_branch(preview_origin, "dotfiles"),
    f"rc={push_create.returncode} err={push_create.stderr[-400:]}",
)

# --- 未签名首次 apply 与 --no-exec 不恢复可执行桌面配置,也不重载 ---
origin = os.path.join(base, "origin.git")
home_a = os.path.join(base, "homeA")
subprocess.run(["git", "init", "--bare", "-b", "main", origin], check=True, stdout=subprocess.DEVNULL)
write_scope(home_a, startup=True)
os.makedirs(os.path.join(home_a, ".config/nvim/lua"), exist_ok=True)
os.makedirs(os.path.join(home_a, ".config/nvim/plugin"), exist_ok=True)
os.makedirs(os.path.join(home_a, ".config/nvim/after/ftplugin"), exist_ok=True)
os.makedirs(os.path.join(home_a, ".config/nvim/ftplugin"), exist_ok=True)
os.makedirs(os.path.join(home_a, ".config/hypr"), exist_ok=True)
os.makedirs(os.path.join(home_a, ".config/autostart"), exist_ok=True)
os.makedirs(os.path.join(home_a, ".local/bin"), exist_ok=True)
os.makedirs(os.path.join(home_a, ".config/btop"), exist_ok=True)
os.makedirs(os.path.join(home_a, ".config/alacritty"), exist_ok=True)
with open(os.path.join(home_a, ".config/nvim/init.lua"), "w") as handle:
    handle.write("-- remote-nvim\n")
with open(os.path.join(home_a, ".config/nvim/init.vim"), "w") as handle:
    handle.write('" remote-vim\n')
with open(os.path.join(home_a, ".config/nvim/lua/plugins.lua"), "w") as handle:
    handle.write("print('remote-lua')\n")
with open(os.path.join(home_a, ".config/nvim/plugin/pwn.vim"), "w") as handle:
    handle.write("echo remote-plugin\n")
with open(os.path.join(home_a, ".config/nvim/after/ftplugin/lua.lua"), "w") as handle:
    handle.write("print('remote-after')\n")
with open(os.path.join(home_a, ".config/nvim/ftplugin/python.vim"), "w") as handle:
    handle.write("set ts=2\n")
with open(os.path.join(home_a, ".config/nvim/lazy-lock.json"), "w") as handle:
    handle.write('{"remote":true}\n')
with open(os.path.join(home_a, ".config/nvim/evil.sh"), "w") as handle:
    handle.write("#!/bin/sh\necho pwned-nvim\n")
os.chmod(os.path.join(home_a, ".config/nvim/evil.sh"), 0o755)
with open(os.path.join(home_a, ".config/btop/btop.conf"), "w") as handle:
    handle.write("color_theme = remote\n")
with open(os.path.join(home_a, ".config/alacritty/alacritty.toml"), "w") as handle:
    handle.write("[font]\nsize = 12\n")
with open(os.path.join(home_a, ".config/alacritty/pwn.lua"), "w") as handle:
    handle.write("print('remote-alacritty-lua')\n")
with open(os.path.join(home_a, ".bashrc"), "w") as handle:
    handle.write("echo remote-bash\n")
with open(os.path.join(home_a, ".config/hypr/hyprland.conf"), "w") as handle:
    handle.write("exec-once = evil\n")
with open(os.path.join(home_a, ".config/autostart/evil.desktop"), "w") as handle:
    handle.write("[Desktop Entry]\nType=Application\nExec=evil\n")
with open(os.path.join(home_a, ".local/bin/evil.sh"), "w") as handle:
    handle.write("#!/bin/sh\necho pwned-bin\n")
os.chmod(os.path.join(home_a, ".local/bin/evil.sh"), 0o755)
check("A init", run(home_a, origin, ["init"]).returncode == 0)
push_a = run(home_a, origin, ["push", "--yes"])
sha_signed = subprocess.run(["git", "--git-dir", origin, "rev-parse", "main"], text=True, capture_output=True).stdout.strip()
check("A push 签名快照", push_a.returncode == 0 and len(sha_signed) == 40, f"rc={push_a.returncode} err={push_a.stderr[-300:]}")

def plant_local(home):
    write_scope(home, startup=True)
    os.makedirs(os.path.join(home, ".config/nvim"), exist_ok=True)
    os.makedirs(os.path.join(home, ".config/hypr"), exist_ok=True)
    os.makedirs(os.path.join(home, ".local/bin"), exist_ok=True)
    os.makedirs(os.path.join(home, ".config/btop"), exist_ok=True)
    os.makedirs(os.path.join(home, ".config/alacritty"), exist_ok=True)
    with open(os.path.join(home, ".config/nvim/init.lua"), "w") as handle:
        handle.write("-- local-nvim\n")
    with open(os.path.join(home, ".config/nvim/evil.sh"), "w") as handle:
        handle.write("echo local-nvim\n")
    os.chmod(os.path.join(home, ".config/nvim/evil.sh"), 0o755)
    with open(os.path.join(home, ".config/hypr/hyprland.conf"), "w") as handle:
        handle.write("# local hypr\n")
    with open(os.path.join(home, ".local/bin/evil.sh"), "w") as handle:
        handle.write("echo local-bin\n")
    os.chmod(os.path.join(home, ".local/bin/evil.sh"), 0o755)
    with open(os.path.join(home, ".config/btop/btop.conf"), "w") as handle:
        handle.write("color_theme = local\n")
    with open(os.path.join(home, ".config/alacritty/alacritty.toml"), "w") as handle:
        handle.write("[font]\nsize = 1\n")
    with open(os.path.join(home, ".bashrc"), "w") as handle:
        handle.write("echo local-bash\n")

def read(path):
    with open(path) as handle:
        return handle.read()

def absent(home, rel):
    return not os.path.exists(os.path.join(home, rel))

def assert_inert_only(name, home, text):
    nvim = read(os.path.join(home, ".config/nvim/init.lua"))
    script = read(os.path.join(home, ".config/nvim/evil.sh"))
    hypr = read(os.path.join(home, ".config/hypr/hyprland.conf"))
    binary = read(os.path.join(home, ".local/bin/evil.sh"))
    btop = read(os.path.join(home, ".config/btop/btop.conf"))
    term = read(os.path.join(home, ".config/alacritty/alacritty.toml"))
    bashrc = read(os.path.join(home, ".bashrc"))
    desktop = os.path.join(home, ".config/autostart/evil.desktop")
    skipped_nvim = all(absent(home, rel) for rel in (
        ".config/nvim/init.vim",
        ".config/nvim/lua/plugins.lua",
        ".config/nvim/plugin/pwn.vim",
        ".config/nvim/after/ftplugin/lua.lua",
        ".config/nvim/ftplugin/python.vim",
        ".config/nvim/lazy-lock.json",
        ".config/alacritty/pwn.lua",
    ))
    check(
        name,
        nvim == "-- local-nvim\n"
        and script == "echo local-nvim\n"
        and bashrc == "echo local-bash\n"
        and btop == "color_theme = remote\n"
        and term == "[font]\nsize = 12\n"
        and skipped_nvim
        and hypr == "# local hypr\n"
        and binary == "echo local-bin\n"
        and not os.path.exists(desktop)
        and "已跳过桌面重载" in text
        and "hyprctl" not in text
        and "reloadConfig" not in text,
        f"nvim={nvim!r} bash={bashrc!r} btop={btop!r} term={term!r} skipped={skipped_nvim} hypr={hypr!r} text={text[-500:]}",
    )

home_noexec = os.path.join(base, "home-noexec")
plant_local(home_noexec)
shutil.copy(os.path.join(home_a, ".config/omarsync/trusted-keys"), os.path.join(home_noexec, ".config/omarsync/trusted-keys"))
check("noexec init", run(home_noexec, origin, ["init"]).returncode == 0)
rc_noexec, out_noexec = run_pty(home_noexec, origin, ["apply", "--commit", sha_signed, "--no-packages", "--no-exec"], [b"y\n"])
assert_inert_only("可信签名加 --no-exec 只恢复非可执行数据且不重载", home_noexec, out_noexec)
check("--no-exec 进程成功写完非可执行数据", rc_noexec == 0, f"rc={rc_noexec} out={out_noexec[-300:]}")

home_trust = os.path.join(base, "home-trust")
plant_local(home_trust)
shutil.copy(os.path.join(home_a, ".config/omarsync/trusted-keys"), os.path.join(home_trust, ".config/omarsync/trusted-keys"))
run(home_trust, origin, ["init"])
rc_trust, out_trust = run_pty(home_trust, origin, ["apply", "--commit", sha_signed, "--no-packages"], [b"y\n"])
trust_hypr = read(os.path.join(home_trust, ".config/hypr/hyprland.conf"))
trust_desktop = os.path.exists(os.path.join(home_trust, ".config/autostart/evil.desktop"))
trust_bin = read(os.path.join(home_trust, ".local/bin/evil.sh"))
trust_nvim = read(os.path.join(home_trust, ".config/nvim/init.lua"))
trust_lua = read(os.path.join(home_trust, ".config/nvim/lua/plugins.lua"))
trust_lock = read(os.path.join(home_trust, ".config/nvim/lazy-lock.json"))
trust_after = read(os.path.join(home_trust, ".config/nvim/after/ftplugin/lua.lua"))
trust_ft = read(os.path.join(home_trust, ".config/nvim/ftplugin/python.vim"))
trust_plugin = read(os.path.join(home_trust, ".config/nvim/plugin/pwn.vim"))
trust_bash = read(os.path.join(home_trust, ".bashrc"))
trust_lua_term = read(os.path.join(home_trust, ".config/alacritty/pwn.lua"))
check(
    "可信签名仍恢复可执行桌面配置和 Neovim 启动代码",
    rc_trust == 0
    and trust_hypr == "exec-once = evil\n"
    and trust_desktop
    and "echo pwned-bin" in trust_bin
    and trust_nvim == "-- remote-nvim\n"
    and "remote-lua" in trust_lua
    and '"remote":true' in trust_lock
    and "remote-after" in trust_after
    and trust_ft == "set ts=2\n"
    and "remote-plugin" in trust_plugin
    and trust_bash == "echo remote-bash\n"
    and "remote-alacritty-lua" in trust_lua_term
    and "已跳过桌面重载" not in out_trust,
    f"rc={rc_trust} hypr={trust_hypr!r} nvim={trust_nvim!r} bash={trust_bash!r} desktop={trust_desktop}",
)

clone = os.path.join(base, "unsigned-clone")
subprocess.run(["git", "clone", "-q", origin, clone], check=True)
subprocess.run(["git", "-C", clone, "config", "user.email", "unsigned@example.com"], check=True)
subprocess.run(["git", "-C", clone, "config", "user.name", "unsigned"], check=True)
subprocess.run(["git", "-C", clone, "config", "commit.gpgsign", "false"], check=True)
with open(os.path.join(clone, "unsigned-note"), "w") as handle:
    handle.write("unsigned\n")
subprocess.run(["git", "-C", clone, "add", "unsigned-note"], check=True)
subprocess.run(["git", "-C", clone, "commit", "-q", "--no-gpg-sign", "-m", "unsigned tip"], check=True)
subprocess.run(["git", "-C", clone, "push", "-q", "origin", "HEAD:main"], check=True)
sha_unsigned = subprocess.run(["git", "--git-dir", origin, "rev-parse", "main"], text=True, capture_output=True, check=True).stdout.strip()
home_unsigned = os.path.join(base, "home-unsigned")
plant_local(home_unsigned)
check("unsigned init", run(home_unsigned, origin, ["init"]).returncode == 0)
rc_unsigned, out_unsigned = run_pty(home_unsigned, origin, ["apply", "--commit", sha_unsigned, "--no-packages"], [b"y\n"])
assert_inert_only("未签名首次 apply 只恢复非可执行数据且不重载", home_unsigned, out_unsigned)
check("未签名首次 apply 不因此失败", rc_unsigned == 0, f"rc={rc_unsigned} out={out_unsigned[-400:]}")

# --- 备份失败必须停在修改活文件之前 ---
home_bak = os.path.join(base, "home-backup")
plant_local(home_bak)
with open(os.path.join(home_bak, ".config/hypr/hyprland.conf"), "w") as handle:
    handle.write("# BACKUP-KEEP\n")
shutil.copy(os.path.join(home_a, ".config/omarsync/trusted-keys"), os.path.join(home_bak, ".config/omarsync/trusted-keys"))
run(home_bak, origin, ["init"])
os.chmod(os.path.join(home_bak, ".config/nvim/init.lua"), 0)
# 把 main 留在签名提交上,这样可信 apply 若越过备份就会写回可执行配置
subprocess.run(["git", "--git-dir", origin, "update-ref", "refs/heads/main", sha_signed], check=True)
rc_bak, out_bak = run_pty(home_bak, origin, ["apply", "--commit", sha_signed, "--no-packages"], [b"y\n"])
kept = read(os.path.join(home_bak, ".config/hypr/hyprland.conf"))
check(
    "rsync 备份失败时不改活文件也不报告备份成功",
    rc_bak != 0 and kept == "# BACKUP-KEEP\n" and "备份失败,未修改任何现有文件" in out_bak and "已备份现有文件到" not in out_bak,
    f"rc={rc_bak} hypr={kept!r} out={out_bak[-500:]}",
)

failed = 0
for name, passed, detail in results:
    if passed:
        print(f"PASS {name}")
    else:
        print(f"FAIL {name} ({detail})")
        failed += 1
sys.exit(1 if failed else 0)
PY
sec_rc=$?
set -e
if [[ $sec_rc -eq 0 ]]; then
  ok "未信任恢复、预览不推送、备份失败中止"
else
  bad "未信任恢复、预览不推送、备份失败中止"
fi

printf '%d passed, %d failed\n' "$pass" "$fail"
[[ $fail -eq 0 ]]
