# 宝塔单机部署 · v0.1.5.18

升级前备份 PostgreSQL、已导入的角色包和上传素材。将完整候选版解压到部署目录，保留 `character-packages/` 与 `rules/` 在候选程序旁的原有位置，按下方激活流程执行迁移 009 和种子初始化。正式网页使用构建时绑定的 GitHub 资源清单，角色包 ZIP 与皮肤也按摘要下载。切换后用原账号重进一个旧房，再开一个新房核对角色池。发布、内容回滚和备份步骤见随包《正式角色包管理与恢复》。

v0.1.5.14 先发布加密美术到 GitHub，再激活网站。构建机运行 `npm run art:publish -- --publish`，确认输出中的标签已验证；浏览器按网页中的清单哈希选取标签，自动测速并切换可用线路。升级 Nginx 模板时把 `/art-worker.js` 和 `/art-sources-v1.js` 一起按 JavaScript 提供并允许重新验证。保留 `web/_art/` 以兼容旧页面。回退及跨域网络要求见部署包内 `RELEASE_NOTES.md`。网页使用 HTTPS，数据库沿用原结构。

v0.1.5.13 的旧页面在主站和管理页共用一份同源美术清单。将完整 `web/` 随候选版本一起切换，保留 `web/art-worker.js` 与 `web/_art/`，便于旧页面完成下载。

合并本版 Nginx 模板的 `/art-worker.js`、`/_art/`、`/assets/`、`/admin/media/` 及其对应的 previous 回退配置。HTML 按原配置每次重新获取，worker 允许重新验证，按内容哈希命名的密文和清单可长期缓存。保留 `previous`，可让切换时尚在下载的页面继续取得上一版清单和文件；从 v0.1.5.12 升级时，已打开的旧页面也能从上一版读取图片。

升级或回滚后，用同一浏览器刷新大厅，核对资源进度并进入选角。v0.1.5.14 的新页面可在浏览器网络面板看到跨域清单探测和所选线路的密文请求；v0.1.5.13 的首次下载记录在游戏服务器 `/_art/blobs/` 日志。再次打开相同版本或切换场景时，这些媒体下载均应为零。玩家上传文件仍使用既有的 `/uploads/` 与授权 API。

v0.1.5.10 修复本地选牌或选目标时重播旧受伤、光束和战报浮窗的问题。按原流程整份更新 release；不新增数据库迁移、配置或依赖，保留已有管理员、玩家和上传数据。本次修复说明见部署包内 `RELEASE_NOTES.md`。

v0.1.5.9 将全部本地模式规则和AI迁为浏览器Go/WebAssembly，角色包可用于本地注册能力。`npm run build` 会使用预装Go构建配套Wasm与JS，必须整份部署生成的`web/_engine/`。不新增服务、端口或数据库迁移，继续执行001—008。联机规则和房间协议保持原实现，账号与内容数据不重置。详见`docs/v0.1.5.9本地Go引擎迁移说明.md`（部署包内`LOCAL_ENGINE.md`）。

从v0.1.5.8起支持角色包与后台模式配置，数据库包含008_character_packages.sql。按本文停服备份后执行幂等migrate；现有管理员、玩家和目录保持。角色包与配置详见仓库docs/v0.1.5.8角色包使用说明.md。需由运维合并client_max_body_size 21m以支持包上传，不自动修改Nginx或证书。

此前版本已修复联机战报入口和公开记录持久保存，统一中文身份/胜负名称；阵亡角色显示真实身份徽章与阵亡遮罩，角色名及玩家昵称居中，手牌数与姓名分离。继续整份更新前后端，已有001—008保持不变。

v0.1.5.8继续支持九组人物技能、锦囊和装备；倒计时移到右上角，按观察者座位播放全角色动作；等待室先全员准备，再进入身份分配与选角，全员确认角色后自动开始。保留公开/密码房、权威结算、实时视图与持久化。本次新增008角色包迁移，执行migrate确保001—008已就绪，保留已有管理员、玩家、UID、好友和目录数据。没有内置管理员或数据库快照。完整规则范围、资源上限及验收见[联网规则说明](ONLINE.md)。

生产仍按宝塔AI项目托管一个Go进程：Nginx出同源静态文件并终结HTTPS，接口只反代回环地址，使用既有PostgreSQL。实时通信为SSE，无新增服务或端口。其他七名角色暂无已定义技能，2v2与斗地主联网模式后续迁移；原本地练习保留。应用不安装运行时、不修改Nginx/证书/系统服务，不以root运行。

## 1. 环境及路径

目标环境由运维提供：Ubuntu 26.04 x86_64、宝塔13.1.0、系统Nginx1.28.3、PostgreSQL18.6，预装Go1.26.8及Node22.22.1。源码构建脚本检查这两个工具链版本；通过 GO_BIN/NODE_BIN 指定真实可执行路径，留空时使用PATH。启动和停止不调用Go编译器、Node、npm或网络下载。

实际应用目录、工具链子目录、数据库端口/名称/角色、现有vhost及证书路径：由服务器配置决定，仓库不假定具体值。使用前确认 www 对应用目录可写；Nginx worker能遍历应用目录、读取版本静态文件及公开素材。公开目录755、文件644；私有图片和配置不公开。

源码部署要求：bash、git、util-linux（flock/setsid）、iproute2（ss）、curl、tar、coreutils，以及PostgreSQL18对应的pg_dump/pg_restore客户端已通过apt或既有工具链准备好。本程序不安装系统包。Nginx保持已有的80→443与certbot续期配置。

以下命令由 www 执行，在实际应用根目录运行。若原托管进程尚不在本版本releases布局中，先由运维通过原托管方式停掉；新脚本不会误杀未知进程，遇到其他程序占用端口会失败。

```text
<实际应用根目录>/
  backend/ admin/ src/              Git源码
  scripts/ start.sh stop.sh         Git部署/启停脚本
  deploy/baota/                    Git文档和Nginx合并模板
  .env                             私密配置，不入库
  dist/                            静态构建产物，不入库
  releases/<版本>/bin/mingrensha    Go构建产物，不入库
  releases/<版本>/web/             主站和admin/静态产物，不入库
  current previous                 当前/上一版本链接，不入库
  data/uploads/private/            私有素材，运行期可写，不入库
  data/uploads/public/             公开素材，运行期可写，不入库
  data/tmp/ run/ .cache/ backups/   临时数据、PID/锁、构建缓存和备份，不入库
```

## 2. 配置

```bash
cd /www/wwwroot/你的实际项目目录
# 仅首次创建；不要覆盖现有生产配置
test -f .env || cp .env.example .env
chmod 600 .env
# 编辑.env，填写实际DATABASE_URL，以及需要指定的GO_BIN/NODE_BIN/PG工具路径
```

`.env`是可信的Shell配置：含特殊字符的值用单引号引用；密码在DATABASE_URL中须URL编码。不要把密码发到聊天或日志。Go只读取环境变量，不解析该文件。

必填：DATABASE_URL；serve还要求PUBLIC_ORIGIN、COOKIE_SECURE、REGISTRATION_OPEN。Secure Cookie要求HTTPS Origin及显式可信代理。默认部署示例为：

```dotenv
DATABASE_URL=''
HTTP_ADDR='127.0.0.1:8080'
PORT='8080'
PUBLIC_ORIGIN='https://mingrensha.snoweven.com'
COOKIE_SECURE='true'
REGISTRATION_OPEN='true'
MAX_ACTIVE_ROOMS='20'
MAX_REALTIME_CONNECTIONS='100'
INITIAL_SETUP_TOKEN=''
TRUSTED_PROXIES='127.0.0.1/32'
UPLOAD_DIR='data/uploads'
RUN_USER='www'
```

DATABASE_URL必须填真实连接信息，例子故意留空以使误配置立即失败。HTTP_ADDR优先于PORT；同时指定但不一致会报错。不接受公网监听地址。APP_ROOT通常由脚本根据所在目录确定；需要另设时，在调用脚本前导出真实根目录。UPLOAD_DIR可配置相对/绝对路径，但必须位于APP_ROOT内部；符号链接也不能逃逸该根目录。

## 3. 真实IP与日志

Nginx模板将X-Forwarded-For覆盖成 `$remote_addr`，不拼接浏览器自带的头。Go仅在TCP对端属于TRUSTED_PROXIES时采信XFF/XFP，并从代理链右侧识别第一个非可信地址。重复、非法、过长的转发头不会提供任意客户端地址；非可信来源的转发头全部忽略。支持IPv4、IPv6及IPv4映射地址。

真实IP用于限流、JSON请求日志及登录事件；登录和GET `/api/v1/me`还返回调用者自己的 `connection.ip`、`connection.protocol`。不向普通玩家返回他人的IP。公网客户端经Nginx访问时才能得到公网连接地址；直接在本机调用8080看到回环地址属于正常结果。不要为了测试把整个公网网段加入可信代理。

请求日志含request_id、client_ip、protocol、method、path、status、duration_ms、bytes；不含查询字符串、Cookie、Authorization或请求体。登录事件另含user_id以便关联排查。应用只写stdout/stderr，由面板既有收集机制接到 `.aiproject/api.log`，不自行轮转。

## 4. 构建、迁移与上线

源码是正式发布入口。运行用户www，先确保git工作区无未保存修改：

```bash
git status --short
git pull --ff-only
bash scripts/build-bt.sh
release_id="$(cat run/candidate)"
candidate="$PWD/releases/$release_id"

bash stop.sh
# 此命令也适用于首次迁移：使用新候选程序调用已有pg_dump
bash scripts/backup.sh "$release_id"

set -a
. ./.env
set +a
"$candidate/bin/mingrensha" migrate
"$candidate/bin/mingrensha" seed
"$candidate/bin/mingrensha" assets-migrate

bash scripts/activate.sh "$release_id"
bash scripts/render-nginx.sh
# 运维审核run/nginx.generated.conf，合并到既有vhost；此脚本不会写/etc或reload。
# 运维通过已安装的nginx执行配置检查和reload，保留现有证书及ACME配置。
bash start.sh
curl --noproxy '*' -fsS http://127.0.0.1:8080/health/ready
curl -fsS https://mingrensha.snoweven.com/health/ready
```

每条迁移/备份命令失败时停止后续步骤，处理错误再继续。构建阶段使用npm ci、go mod download及校验锁文件；缓存与临时文件在应用目录内，GOTOOLCHAIN=local防止自动下载工具链。构建不会覆盖current。先构建主站，再构建管理端；其资源分别位于 `/_app/` 与 `/admin/assets/`，管理端不复制公共目录。

### 首次访问创建管理员

默认不运行create-admin。空数据库启动时生成私密文件data/initial-setup.key（0600），日志仅记录路径。运行用户在服务器应用根目录的私有终端读取：

```bash
cat data/initial-setup.key
```

访问网站，在首次初始化窗口填写密钥、管理员用户名、昵称和密码。INITIAL_SETUP_TOKEN可选，用于运维预设32至128字节且无首尾空白的密钥；配置后使用该值，不生成文件。无默认管理员密码。公共玩家注册开关不影响管理员初始化。

创建后数据库永久记录管理员ID；并发请求也只能成功一次，密钥文件自动删除，旧密钥不能再次创建账号。清Cookie、换浏览器或重启服务都不会重新初始化。后续访问显示游戏；管理员登录后进入/admin/，在「账号设置」修改密码。改密撤销该管理员所有设备会话，其他玩家会话保留。账号不能删除、替换、降权或封禁，也不能提升其他玩家为管理员。create-admin命令同样遵守一次初始化限制。

### 从旧版本升级

v0.1.5.8新增008角色包迁移。新房间使用identity5-packages-v3，兼容旧identity5-skills-v2和identity5-basic-v1房间，技能步骤、私密查看、装备与事件序号随快照保存；新程序兼容identity5-basic-v1进行中房间，不将旧房间切换规则。重启时旧等待室回到“先准备”阶段，清空旧等待室身份/选角/准备；已开始对局保留身份、手牌、体力和匹配ID。新流程的选角确认单独保存并在刷新/重连后恢复。前后端必须一起切换版本，旧页面应刷新。原v0.5发布已更正为v0.1.5，本次发布号为v0.1.5.8。


v0.1.5新增007迁移：房间is_public及password_hash和公开列表索引，不改001—006。无需新环境变量、依赖、端口或Nginx规则。新进程升级旧等待室为“等待到齐再分配身份”，清空旧等待室的选角/准备；已有进行中对局保留身份、手牌和匹配ID。账号与其他业务数据保留。旧版本不校验房间密码，降级前必须关闭全部房间，见回滚章节。


v0.1.4新增005迁移：为已有账号（含管理员）补齐不可变的随机8位公开UID，保留原内部ID、密码、会话及唯一管理员身份；新注册自动分配UID，由数据库锁与唯一索引防止重复。好友申请与双向好友关系存入PostgreSQL，程序重启后保留；不需要新增环境变量、后台服务或Nginx路由。昵称可重复，按完整昵称查找时返回UID供确认。

先构建候选版本、停止旧服务并完成备份，再运行候选程序的migrate、seed、assets-migrate，随后切换与启动。已发布001—004迁移保持原样。005为增量表/列/触发器，回退v0.1.3程序时可保留新增数据；旧程序不显示UID和好友功能，再次升级即可恢复。若主动恢复升级前数据库备份，升级后新增的UID和好友数据会丢失，因此常规程序回滚无需降级数据库。

004迁移保留单个既有系统管理员的ID、用户名和密码，不弹出首次窗口。原内容管理员转为普通玩家并撤销旧会话，账号及业务数据保留。旧库如有多个系统管理员，迁移会回滚并明确报错；先在原管理后台确认要保留的用户名，再由运维明确选择：

```bash
# 服务保持停止，配置已加载；填写确实要保留的既有管理员
export ADMIN_USERNAME='实际管理员用户名'
"$candidate/bin/mingrensha" select-admin --confirm-role-changes
unset ADMIN_USERNAME
"$candidate/bin/mingrensha" migrate
```

其余旧系统管理员保留为玩家，旧会话撤销。选择命令只在004迁移之前有效，之后不能替换管理员。迁移失败时不能继续activate/start新版本；处理完再继续原部署步骤。

宝塔AI项目：运行用户www，端口8080；start_cmd填 `bash <实际应用根目录>/start.sh`，stop_cmd填 `bash <实际应用根目录>/stop.sh`。不要同时再托管一份Go/Node开发服务器。脚本共用flock，精确检查/proc中的二进制路径与serve参数；正常PID还核对启动时间。后台进程关闭锁fd9。stop为TERM→等待→KILL，未运行也成功。服务器重启后可重复调用start，开机调用由面板或运维触发。

stop不依赖数据库配置，也不会source.env，因此配置文件缺失或填写错误时仍可停止已运行进程。若使用自定义RUN_USER而非默认www，调用stop时也须在环境中明确提供该用户。

### 预构建包

`npm run build:release`可生成不含任何容器配置的Linux amd64辅助包及SHA-256校验文件。其布局与上述releases一致，但不含Git源码，不能代替正式的git pull工作流。包内元数据记录实际编译器和源提交，预构建不代表已在目标服务器运行验收。

解压后核对SHA256SUMS，创建.env；读取run/candidate后先 `chmod 755 "releases/$release_id/bin/mingrensha"`，再执行migrate、seed、assets-migrate、activate和start。保留源码仓库时，建议直接使用源码部署步骤。

## 5. 上传与历史数据

玩家主页使用同源 `/?player=8位UID` 分享名片，登录后可发申请。链接不携带登录凭据、用户名、内部ID或IP，公开接口仅含UID、昵称、注册时间。主页与好友页是纯静态前端的一部分，无需新增静态目录。名片用于添加好友；联机邀请使用/?room=六位房号，不含密码或会话。

图片规范化、大小/尺寸校验、内容哈希去重和引用保护保留。文件落 `UPLOAD_DIR/private` 和 `UPLOAD_DIR/public`；只有public映射到Nginx `/uploads/`。草稿图片仍通过会话保护的API读取。历史API地址继续有效，发布图片307跳转到Nginx公开文件地址。

003迁移只增加磁盘迁移元数据，不修改001/002，也不立即删除旧bytea。兼容阶段新图同时保存磁盘及数据库副本，便于回退与修复；这会占用两份存储，稳定后再单独规划移除数据库副本，不能直接手工清列。

`assets-migrate`逐项验证原图哈希并导出，重复执行不会改写已发布文件；同路径内容不一致会报错。正常启动仅快速检查已迁移文件的存在性和大小，缺失时从兼容副本恢复，避免每次启动全量读取图片；完整哈希验证使用显式迁移命令。

发布先提交经过验证的不可变发布记录，再准备其公开文件；文件失败时保留旧当前指针，审核通过的历史记录仍会留存。文件就绪后再次检查revision并切换当前版本，避免覆盖其他编辑。仅保存草稿不公开图片。旧发布引用的文件保持不变。

备份必须包含数据库及uploads目录；不要只保留其中一份。历史发布素材不会自动清理，磁盘需按实际使用设置容量告警；当前和上一程序版本之外的旧releases、构建缓存和旧备份由运维确认后清理，脚本不自动递归删除。

## 6. 备份与回滚

面板计划任务以www执行 `bash <实际应用目录>/scripts/backup.sh`。脚本共用生命周期锁，短暂停止写入，完成pg_dump、上传文件及私有角色包打包、版本信息和校验清单后恢复原来的运行状态。因此会有短暂停机，不宣称热备或零停机。备份只留本机会受同盘故障影响，应把完成的备份及单独受控的.env另存到运维备份位置，不引入额外服务。

pg_dump连接参数从DATABASE_URL在内存中解析为子进程环境；密码不出现在参数或应用日志中。备份失败会返回非零并尝试恢复原服务，失败目录不算有效备份。

程序回滚（确认数据库兼容后）：

**从v0.1.5.8降级v0.1.5.1或更早版本前，必须先让所有玩家离开，并保持新进程运行至少60秒，让所有公开/私密房间关闭。v0.1.5.1不识别技能规则，v0.1.5的准备流程与当前不同，v0.1.4.2及更早程序不校验007中的密码，均不能承接本版活跃房间。** 使用新程序只读子命令确认（非零时停止回滚）；不要删除数据库中的房间或007列。

```bash
set -a; . ./.env; set +a
./current/bin/mingrensha rooms-empty
# 仅activeRooms=0且退出码0时继续；停止服务后可再执行一次，排除检查期间的新入席。
```

```bash
bash stop.sh
./current/bin/mingrensha rooms-empty
bash scripts/rollback.sh --schema-compatible
bash start.sh
curl -fsS https://mingrensha.snoweven.com/health/ready
```

这只切换current/previous，不恢复或降级数据库。首次从旧部署布局迁入时，previous可能不存在；旧Nginx root、旧二进制和原托管方式必须由运维另行保存，不能把不存在的回退点当作可用。

需要覆盖数据库恢复时，先停服务并再次备份目标，明确选对数据库和匹配的图片备份，再执行：

```bash
bash stop.sh
bash scripts/backup.sh
set -a; . ./.env; set +a
# 填写之前需要恢复的备份，而非刚刚生成的保护性备份
task_application_root="$(pwd -P)"
task_backup="$task_application_root/backups/实际备份目录"
(cd "$task_backup" && sha256sum -c SHA256SUMS)
test -f "$task_backup/uploads.tar.gz"
./current/bin/mingrensha restore --file "$task_backup/database.dump" --confirm-data-loss
task_uploads="${UPLOAD_DIR:-data/uploads}"
[[ "$task_uploads" == /* ]] || task_uploads="$task_application_root/$task_uploads"
task_uploads="$(realpath -m -- "$task_uploads")"
[[ "$task_uploads" == "$task_application_root/"* ]] || exit 1
task_suffix="$(date -u +%Y%m%dT%H%M%SZ)-$$"
task_restored="$task_application_root/data/restored-uploads-$task_suffix"
mkdir -m 700 -- "$task_restored"
tar -xzf "$task_backup/uploads.tar.gz" -C "$task_restored"
if [[ -d "$task_uploads" ]]; then mv -- "$task_uploads" "$task_uploads.before-restore-$task_suffix"; fi
mkdir -p -- "$(dirname -- "$task_uploads")"
mv -- "$task_restored" "$task_uploads"
task_packages="${CHARACTER_PACKAGE_DIR:-data/character-packages}"
[[ "$task_packages" == /* ]] || task_packages="$task_application_root/$task_packages"
task_packages="$(realpath -m -- "$task_packages")"
[[ "$task_packages" == "$task_application_root/"* ]] || exit 1
# A v0.1.5.8 backup with imported package records must include this archive.
if [[ -f "$task_backup/character-packages.tar.gz" ]]; then
  task_restored_packages="$task_application_root/data/restored-packages-$task_suffix"
  mkdir -m 700 -- "$task_restored_packages"
  tar -xzf "$task_backup/character-packages.tar.gz" -C "$task_restored_packages"
  if [[ -d "$task_packages" ]]; then mv -- "$task_packages" "$task_packages.before-restore-$task_suffix"; fi
  mkdir -p -- "$(dirname -- "$task_packages")"
  mv -- "$task_restored_packages" "$task_packages"
fi
./current/bin/mingrensha assets-migrate
bash start.sh
```

上述命令逐条确认成功后再继续；任何校验或恢复失败都先保持服务停止，不使用不完整备份。这里只解压本应用生成且校验通过的上传备份。

本批在独立临时数据库中验证了pg_dump/pg_restore往返，未对用户开发库执行恢复。完整业务库加文件的Linux灾难恢复仍需在独立服务器环境演练。

## 7. 验收

```bash
curl -sSI http://mingrensha.snoweven.com/
curl -fsS https://mingrensha.snoweven.com/ >/dev/null
curl -fsS https://mingrensha.snoweven.com/admin/ >/dev/null
curl -fsS https://mingrensha.snoweven.com/health/live
curl -fsS https://mingrensha.snoweven.com/health/ready
curl -fsS https://mingrensha.snoweven.com/api/v1/catalog/current >/dev/null
curl -fsS https://mingrensha.snoweven.com/api/v1/setup
curl -sS -o /dev/null -w '%{http_code}\n' https://mingrensha.snoweven.com/api/v1/me
curl -sS -o /dev/null -w '%{http_code}\n' https://mingrensha.snoweven.com/.env
ss -ltnp 'sport = :8080'
bash start.sh
bash start.sh
bash stop.sh
bash stop.sh
bash start.sh
```

预期：HTTP跳转HTTPS，页面/健康/目录200，未登录me为401，.env为404；仅回环监听，重复启动不增加进程。登录后用浏览器同源请求 `/api/v1/me` 查看connection.ip，检查登录响应Cookie的HttpOnly/Secure/SameSite。再检查日志client_ip和登录user_id关联；经公网Nginx发伪造XFF时不能把IP改为伪造值。

浏览器逐项确认主站/管理端JS、CSS、字体加载正常，管理端资源不引用根/assets；不存在资源404而非HTML。上传图片并发布、重启后仍可读；匿名不能访问草稿图。检查HEAD缓存：HTML不长期缓存，哈希资源和已发布图片immutable。

全新库初始化前GET /api/v1/setup应返回required=true，完成后为false，重启和清Cookie仍为false；健康检查200表示服务可用，初始化前不代表已经创建管理员。用两个独立浏览器检查首次页面只在未初始化时出现；完成后普通玩家能注册/登录游戏、访问/admin/被拒绝。管理员在后台「账号设置」修改密码后，所有管理员旧会话和旧密码失效，新密码可登录；其他玩家会话保留，不能删除或重新创建管理员。

v0.1.4验收：分别登录两个玩家，检查UID为不重复的8位数字；已有玩家的原密码可用，刷新或重启后UID不变。按完整昵称和UID分别查找另一玩家，发送申请后由对方同意，双方好友列表应一致。拒绝、撤回和解除关系都应生效；同名玩家以UID区分。在玩家主页复制UID、分享名片链接，用未登录窗口打开，再登录发送申请。公开名片只返回uid/nickname/createdAt；主站大厅「好友」在「学习玩法」左边，牌桌设置的「重新开局」单行且在第一排。无需新增Nginx配置。

v0.1.5.8联机验收：登录五个独立账号，确认公开房间列表可点击、私密房间不列出但可凭房号加入、密码错误不占座。等待室只有准备/取消准备，不出现选角控件；五人全部准备后进入选角页，显示本人身份和公开司令，其余隐藏。分别选角并确认，最后一人确认后自动进入游戏。检查登录/注册窗口背景点击和Esc不关闭，×可关闭；顶部昵称、状态与返回按钮对齐，断网显示重连且昵称不消失。刷新及重启保持身份/手牌/座位，断线60秒规则及其他验收见ONLINE.md。实时通道为SSE，不要求WebSocket连接。

本批可在Windows完成Go/真实数据库测试、生产静态构建、浏览器测试、Linux交叉编译及bash语法检查。当前WSL无法启动，因此未宣称已完成Linux启停、真实Nginx/HTTPS、目标Go1.26.8或宝塔面板实机验收；这些需在给定目标服务器逐项完成。

技能验收：选择九组已定义人物，按ONLINE.md逐项检查；倒计时应在右上角，分别从五个座位观察同一次攻击的起点和目标。起笔与活墨的私密牌面只出现在决策者界面，其他玩家看不到；刷新不重播历史动作。新版本无法让旧服务器解释技能房间，降级前必须先清空活动房间。
