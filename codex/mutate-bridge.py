# python3 -I mutate-bridge.py [--check] [--out <results file>] ["<mutant name>" ...]   each rule taken away in a copy; its arm of test-bridge.sh must redden.
#   --check  plays nothing (a second): each search stands exactly once in the program, each arm named is a scenario of the suite that says those words.
#   --out    each result is written there as it comes; the same command started again plays only what is not there (reset if a file it plays changed).
# Two mutants at a time. A mutant whose search is not there once, or whose control is red, is NOT PLAYED: said at the end, never stops the others.
# A copy of the bridge stands in a small tree that has the bus in bin/ beside its folder, where the program looks; a copy of start.sh has a tree
# of its own, with the installer too. Before a scenario's first mutant the copy UNCHANGED is played on it: a scenario that is red by itself
# proves nothing about a mutant.
import subprocess, os, sys, tempfile, shutil, re, hashlib, threading
from concurrent.futures import ThreadPoolExecutor
H=os.path.dirname(os.path.abspath(__file__))+'/'
REPO=os.path.dirname(H.rstrip('/'))
src=open(H+'bridge.mjs').read(); start=open(H+'start.sh').read()
TEST=H+'test-bridge.sh'
# name, [(find, replace)], scenario, words of the arm that must redden
M=[
 ('K1 drain anchored in the folder', [('"--agent-root", ROOT]','"--agent-root", DIR]')], 'k1', "K1: the project is the root's"),
 ('K1 send from the folder', [('timeout: 60_000, cwd: ROOT, env','timeout: 60_000, cwd: DIR, env')], 'k1', 'reaches the true leader'),
 ('K4 limit not told', [('if (!ME || at - now() > STUCK) notice(', 'if (0) notice(')], 'k4', 'K4: the limit towards Codex'),
 ('K4 odd notice not counted', [('\tst.hours.toClaude.push(now()); keep()\n}','\tkeep()\n}')], 'k4b', 'K4: six files'),
 ('K4 others of a look not marked', [('\tfor (const [k] of fresh) st.told[k] = now()\n','')], 'k4b', 'K4: six files'),
 ('K5 key without print', [('odd.push([`odd:${name}:${p}`, name])\n\t\t\t\tcontinue','odd.push([`odd:${name}`, name])\n\t\t\t\tcontinue')], 'k5', 'written again is told again'),
 ('K5 box never forgotten', [('delete st.told.box; ','')], 'k5', 'a link again'),
 ('K6 no ctime look', [('s.ctimeMs >= since','false')], 'k6', 'K6: both are given'),
 ('K6 any record', [('s.ctimeMs >= since','true')], 'k6', 'one delivered before'),
 ('K9 no try per file', [('} catch (e) {   // one file that cannot be read stops none of the others\n','} catch (e) { throw e\n')], 'k9', 'K9:'),
 ('K10 future is not old', [('(now() < t ? Infinity : now() - t)','now() - t')], 'k10', 'K10: a file dated ahead'),
 ('K12/2g two locks is not moving', [('w.ids.length === 1 && w.conv','w.conv')], 'k12', 'K12:'),
 ('2g two locks is not moving', [('w.ids.length === 1 && w.conv','w.conv')], 'g1', 'moving: neither'),
 ('K13 stays with the last one', [('const t = T.there[0]','const t = T.there.find((c) => c.id === st.thread) || T.there[0]')], 'k13', 'the next letter follows'),
 ('K13 never twice', [('had.includes(t.id) || (!o.again && had.some((id) => T.held.has(id))) || ','')], 's4', 'B1: ten looks'),
 ('2g twice after a move', [('had.includes(t.id) || (!o.again','(!o.again')], 'g3c', 'never twice'),
 ('2g come back is not seen', [('(!g.moved || T.windows.get(g.pid)?.ids.join() === g.id)','!g.moved')], 'g3b', 'it is there'),
 ('K13 no own folder first', [('filter((w) => top && w.rank === top)','filter((w) => w.rank > 0)')], 'k13b', 'own folder first'),
 ('K15 the name again', [("Il vient d'un agent, PAS","Il vient de « ${LEADER} », un agent, PAS")], 'k15', 'K15:'),
 ('K16 name as it is', [('name.replace(/[^\\w .-]/g, "?")','name')], 'k15', 'K16:'),
 ('K18 no longer calm', [('Object.hasOwn(st.sent, name) ? REWRITE : SETTLE','SETTLE')], 'k18', 'K18: written again'),
 ('K19 one read of the locks', [('[1, 2, 3].map(','[1].map(')], 'k19', 'two reads of the kernel'),
 ('K19 inode alone', [('`${parseInt(m[2], 16)}:${parseInt(m[3], 16)}:${m[4]}`', 'm[4]'), ('const lockKey = (s) => `${(s.dev >>> 8) & 0xfff}:${(s.dev & 0xff) | ((s.dev >>> 12) & 0xfff00)}:${s.ino}`', 'const lockKey = (s) => String(s.ino)')], 'k19', 'K19:'),
 ('K20 a file a try', [('createHash("sha1").update(key).digest("hex").slice(0, 12)','now()')], 'k20', 'K20:'),
 ('K21 read whole', [('const words = head(f)','const words = readFileSync(f, "utf8")')], 'k21', 'K21:'),
 ('K3 newest file not read', [('if (c && !o.gave.some','if (0 && !o.gave.some')], 'r1', 'its mark is found'),
 ('2g no notice', [('if (long(k, since)) notice(', 'if (0) notice(')], 'g2', 'the leader is told'),
 ('2g sub-agent counts', [('.filter((l) => !l.head?.sub && !reviewers.has(l))','.filter((l) => !reviewers.has(l) || !l.none)')], 'g1b', 'does not count'),
 ('2g lockless has no owner', [('rank = d ? rankOf(d) : 0','rank = 0')], 'g2b', "agent's own window has no turn"),
 ('2g moved is seen', [('if (left && !o.again) {','if (0) {')], 'g3', 'given once more'),
 ('2g moved again and again', [('if (left && !o.again) {','if (left) {')], 'g3', 'not a third time'),
 ('4 two in flight', [(' || flying(o, t)) || !mail.length',') || !mail.length')], 'e1', 'one letter in flight'),
 ('4 given again on top of one', [('if (open.some((p) => p !== o && flying(p, t))) continue','')], 'e2', 'its own in flight'),
 ('4 never free', [('return !(last?.type','return !(0 && last?.type')], 's14', 'a turn went by'),
 ('4 notice says unread', [('attend dans la file de Codex','est dans la file de Codex sans être lu')], 'e1', 'the notice says'),
 ('2i only with mail', [('failures(T.mine)\n','if (mail.length) failures(T.mine)\n')], 'i1', 'told with no mail'),
 ('2i not told', [('if (st.failed) notice("failed"','if (0) notice("failed"')], 'i1', 'told with no mail'),
 ('2i reason whole', [('plain(e.message || name || "", 200)','(e.message || name)')], 'i1', 'cut at 200'),
 ('2i rung all the same', [('const held = () => st.failed &&','const held = () => 0 && st.failed &&')], 'i1', 'nothing is rung'),
 ('2i a good turn changes nothing', [('delete st.failed; delete st.told.failed','delete st.told.failed')], 'i1', 'a turn went well'),
 ('2i more than one try', [('if (st.failed) st.failed.next = now() + HOLD   // this was the one try','')], 'i2', 'one, not two'),
 ('2i an Esc is a failure', [('if (type !== "task_complete") continue','if (type === "turn_aborted") t.done = { at, why: "interrupted" }; if (type !== "task_complete") continue')], 'i3', 'neither told'),
 ('2i reset ignored', [('next: resetOf(done) || done.at + HOLD','next: done.at + HOLD')], 'i4', 'the limit is not over'),
 ('2i a past reset taken', [('return at > now() ? at : null','return at')], 'i5', 'a reset already past'),
 ('state of version 3 not read', [('if (!st.taking) return','if (!st.taking || !st.takingAt) return')], 'v3', 'gives what it had taken'),
 # the arms CHECK2 found missing (K11)
 ('B1d a second give not counted', [('st.hours.toCodex.push(now())','if (o.gave.length === 1) st.hours.toCodex.push(now())')], 'kcount', 'B1d'),
 ('S7c no limit on the drain', [('if (held() || over("toCodex", AGENT)) return\n\t// a config','if (held()) return\n\t// a config')], 'kcount', 'S7c'),
 ('B2c no window needed', [('if (!windowOpen())','if (0)')], 'kwin', 'B2c'),
 ('N4 execpolicy is a window', [(', "execpolicy"]', ']')], 'kwin', 'N4: codex execpolicy'),
 ('N5 login is a window', [(' || a.slice(1).some((w) => NOT_A_WINDOW.has(w))','')], 'kwin', 'N5'),
 ('W2 a guardian taken', [('sub = typeof p.source === "object"','sub = false')], 'kwin', 'W2'),
 ('W3 any project', [('rank: !sub && inside(p.cwd) && p.originator === "codex-tui" ? rankOf(p.cwd) : 0','rank: !sub && p.originator === "codex-tui" ? rankOf(p.cwd) || 1 : 0')], 'kwin', 'W3'),
 ('S3d no accents', [("/^[\\p{L}\\p{M}\\p{N} ._()'’,+-]+$/u","/^[\\p{L}\\p{N} ._()-]+$/u")], 'kin', 'S3d'),
 ('W4 box a link', [('if (lstatSync(BOX).isDirectory()) files = readdirSync(BOX).sort()','files = readdirSync(BOX).sort()')], 'kin', 'W4'),
 ('W5 no calm', [('if (!s.size || old < (Object.hasOwn(st.sent, name) ? REWRITE : SETTLE)) continue','if (!s.size) continue')], 'kin', 'W5'),
 # a link is held twice since S1 (the look, and the open): both taken away, it is sent; the look alone, a fifo at rest says nothing
 ('W6 a link sent', [('if (!s.isFile() || !/','if (!/'), ('FS.O_NOFOLLOW | ',''), ('if (!fstatSync(fd).isFile()) throw','if (0) throw')], 'kin', 'W6: a link in the outbox'),
 ('W6 what is no file not looked at', [('if (!s.isFile() || !/','if (!/')], 'kin', 'W6: a fifo at rest'),
 ('W7 rings with no mail', [('if (!waits) return','')], 'kring', 'W7'),
 ('W8 never rings', [('if (now() - rungAt < 60_000) return','return')], 'kring', 'W8'),
 ('S5c state gone unsaid', [('} else if (existsSync(LOG)) lostState = "its state file is gone"','}')], 'kstate', 'S5c'),
 ('S6b log never turned', [('> 1 << 20) renameSync','> 1e15) renameSync')], 'kstate', 'S6b'),
 ('N1b a half line taken as read', [('.includes(sought)) return true\n\t\t\t}\n\t\t\tat.pos += end','.includes(sought)) return true\n\t\t\t}\n\t\t\tat.pos += n')], 'kpiece', 'N1b'),
 ('N2 slow is not given', [('const slow = r.error?.code === "ETIMEDOUT"','const slow = false')], 'kslow', 'N2'),
 ('N4 no pause', [('heldBack.set(name, now()); say(`✗ ${name} not sent','say(`✗ ${name} not sent')], 'kpause', 'N4'),
 # 4.1: S1 to S4, N2
 ('S1 a fifo waited for', [(' | FS.O_NONBLOCK','')], 'q1', 'does not wait'),
 ('S1 a link followed', [('FS.O_NOFOLLOW | ','')], 'q1', 'S1: a link'),
 ('S1 the opened file not looked at', [('if (!fstatSync(fd).isFile()) throw','if (0) throw')], 'q1', 'a fifo is not carried'),
 ('S2 the config of the start', [('try { usable() } catch (e)','try { } catch (e)')], 'q2', 'S2: nothing taken'),
 ('S2 JSON is enough', [('if (!a || typeof a !== "object" || Array.isArray(a) || Object.values(a).some((p) => typeof p !== "string")) throw','if (0) throw')], 'q2', 'a folder that is no string'),
 ('S3 the hour frees nothing', [(': age(o.queuedAt) > UNSEEN))',': 0))')], 's14', 'S3: an hour'),
 ('S3 a running turn frees', [('last?.type === "task_complete" && (','last && (')], 's14b', 'a turn still running'),
 ('S3 an Esc frees', [('last?.type === "task_complete" && (','last?.type !== "task_started" && (')], 's14b', 'an Esc older'),
 ('S3 says it waits', [(': lost ? `${Whose(theirs(o))}', ': 0 ? `${Whose(theirs(o))}')], 's14', 'told it did not arrive'),
 ('S3 no turn after counts', [('last.at > o.queuedAt ? age(last.at) > 60_000 :','last.at > o.queuedAt ? false :')], 's14', 'K3: a turn went by'),
 ('S4 the outbox made at any price', [('try { mkdirSync(BOX, { recursive: true }) } catch {}','mkdirSync(BOX, { recursive: true })')], 'q4', 'a link to nowhere'),
 ('N2 any line is an arrival', [('userText(b.toString("utf8", b.lastIndexOf(10, i) + 1, z)).includes(sought)','b.toString("utf8", b.lastIndexOf(10, i) + 1, z).includes(sought)')], 'q5', 'N2: a tool'),
 ('N2 any role', [(' && p.role === "user"','')], 'q5', 'N2: a tool'),
 # S5
 ('S5 nothing is explained', [('standing((d) => sameOwner(d, head.cwd))','0')], 'd1', 'a window stands there: the letter goes'),
 ('S5 always explained', [('standing((d) => sameOwner(d, head.cwd))','99')], 'd1', 'no window stands there'),
 ('S5 any outside folder explains', [('(ownerOf(x) !== undefined && ownerOf(d) === ownerOf(x))','ownerOf(d) === ownerOf(x)')], 'd1', 'another folder explains nothing'),
 ('S5 ours need not stand', [(' && standing((d) => inside(d) && rankOf(d) === top)','')], 'd4', 'none in our folder'),
 ('S5 every window filtered', [('if (head && served(pid)) {','if (head) {')], 'd3', 'a window of its own'),
 ('S5 no file, not counted', [('if (head && served(pid)) {','if (!head && served(pid)) continue\n\t\tif (head && served(pid)) {')], 'd3', 'no file yet still counts'),
 ("S5 the leader's folder counts", [('Math.max(1, ...seen.map((l) => (l.pid === pid && l.head?.rank) || 0))','1')], 'd2', "its own folder's"),
 # S6: the seven mutants of CHECK4 that stayed green
 ('S6 4 any md name', [(r""" || !/^[\p{L}\p{M}\p{N} ._()'’,+-]+$/u.test(name)""",'')], 'kname', 'S6: only plain names'),
 ('S6 5 a record that is a link', [('if (s.isFile() && s.ctimeMs >= since)','if (s.ctimeMs >= since)')], 'krec', 'a record that is a link'),
 ('S6 6 any recipient', [('if (m.to === AGENT) records','records')], 'krec', "another agent's mail"),
 ('S6 7 from and ref raw', [('${plain(m.from, 40)}', '${m.from}'), ('named(plain(pathOf(m), 300))', 'pathOf(m)')], 's15', 'from and ref'),
 ('S6 8 not-owner unsaid', [(' (un agent Codex, pas le propriétaire)','')], 'k15', 'an agent speaks'),
 ('S6 9 any window again', [('if (o.again && o.gave.every((g) => g.moved) && T.windows.has(o.again) && t.pid !== o.again) continue','if (0) continue')], 'g3d', 'not to another window'),
 ('S6 10 no minute', [('last.at > o.queuedAt ? age(last.at) > 60_000 :','last.at > o.queuedAt ? true :')], 's14', 'ended 5 s ago'),
 # S7: mutants 1 to 3 of CHECK4
 ('S7 1 the bus of the project', [('const BUS = resolve(arg("bus", ','const BUS = resolve(arg("bus", join(ROOT, ".comm", "bin") || ')], 's12', 'its stub and the project'),
 ("S7 2 a bus in the agent's folder", [('if (BUS === DIR || BUS.startsWith(DIR + sep)) die','if (0) die')], 's12', "a bus in the agent's own folder"),
 ('S7 3 a link followed by the look', [('const s = lstatSync(f), old','const s = statSync(f), old')], 'kin', 'a link to nowhere is told'),
 # 4.2: CHECK41's B1, S1 to S4, N2
 ('B1 one window explains any number', [(' >= seen.filter((l) => l.pid === pid && l.head && sameOwner(l.head.cwd, head.cwd)).length',' > 0')], 'onewin', 'one window for two'),
 ('B1 a window with a lock of its own explains', [(' && !locks.some((l) => l.pid === Number(p))','')], 'ownproc', 'a lock of its own'),
 ('S1 held again is not told', [('if (/^(moving|none|two):/.test(k))','if (0)')], 'again', 'TOLD again'),
 ('S2 the old words', [("Si une autre conversation s'ouvre, il y sera donné : ne le renvoie que s'il presse.","Renvoie-le s'il compte encore.")], 'resend', 'does not ask to send it again'),
 ('S3 nobody told', [('return long("none", since) && notice(`none:${stamp().slice(0, 10)}`, `Une fenêtre Codex est ouverte', 'return 0 && notice(`none:${stamp().slice(0, 10)}`, `Une fenêtre Codex est ouverte')], 'noturn', 'the leader is told, once'),
 ('S3 told at once', [('return long("none", since) && notice(`none:${stamp().slice(0, 10)}`, `Une fenêtre Codex est ouverte', 'return notice(`none:${stamp().slice(0, 10)}`, `Une fenêtre Codex est ouverte')], 'noturn', 'not told at once'),
 ('S3 once for ever', [('return long("none", since) && notice(`none:${stamp().slice(0, 10)}`, `Une fenêtre Codex est ouverte', 'return long("none", since) && notice(`none:`, `Une fenêtre Codex est ouverte')], 'noturn', 'told again the next day'),
 ('S3 a second notice beside the present one', [('const w = T.moving || T.fresh\n','const w = T.moving || T.fresh\n\tif (since.length && age(Math.min(...since)) > STUCK) notice("none:x", "aucune conversation de gpt")\n')], 'noturn2', 'its present notice'),
 ('S4 not made again', [('if (!existsSync(BOX)) try { mkdirSync(BOX) } catch {}','')], 'nobox', 'made again'),
 ('S4 no outbox is silent', [('if (!files) {','if (!files && lstatSync(BOX, { throwIfNoEntry: false })) {'), ('for (const name of files) {','for (const name of files || []) {')], 'nobox', 'it cannot be made'),
 ('N2 the mark alone', [('const sought = headed(mark)','const sought = mark')], 'quote', 'a person who quotes'),
 ('N2 the mark alone, a note', [('const sought = headed(mark)','const sought = mark')], 'quote2', 'the first has not'),
 ('N2 the head sought in the raw bytes', [('for (let i = b.indexOf(mark), z; i >= 0; i = b.indexOf(mark, z)) {','for (let i = b.indexOf(sought), z; i >= 0; i = b.indexOf(sought, z)) {')], 'quote', 'written as JSON escapes'),
 # CHECK41's mutants A, B, C, D, G
 ("S5 A the leader's window is enough for ours", [('standing((d) => inside(d) && rankOf(d) === top)','standing((d) => inside(d) && rankOf(d) > 0)')], 'aA', 'ours must stand'),
 ("S5 B another program's counts as ours", [('(inside(head.cwd) ? rankOf(head.cwd) : 0) < top','head.rank < top')], 'aB', "it is not another's"),
 ('S5 C the server is a window', [('"app-server", "exec-server"','"exec-server"')], 'aC', 'nor is a second server'),
 ("S5 D a sub-agent's lock in the server", [('.filter((l) => !l.head?.sub && !reviewers.has(l))','.filter((l) => (!l.head?.sub || served(l.pid)) && !reviewers.has(l))')], 'aD', 'does not count'),
 ('S5 G the first conversation that had it', [('o.gave?.at(-1)?.id','o.gave?.[0]?.id')], 'aG', 'the leader is told so'),
 # states already right, now held
 ('two of ours is not moving', [('w.ids.length === 1 && w.conv','w.conv')], 'twoours', 'two of ours: held'),
 ('a folder under explains nothing', [('const sameOwner = (d, x) => d === x || (ownerOf(x) !== undefined && ownerOf(d) === ownerOf(x))','const sameOwner = (d, x) => d === x')], 'sub', 'given to ours'),
 ('theirs alone is enough', [(' && standing((d) => inside(d) && rankOf(d) === top)','')], 'sub2', 'theirs alone'),
 ('a linked folder explained', [('standing((d) => sameOwner(d, head.cwd))','99')], 'symlinked', 'the session names the link'),
 ('any name with codex is a window', [('/(^|\\/)codex$/','/codex/')], 'names', 'none explains'),
 ('an unread window explained', [('standing((d) => sameOwner(d, head.cwd))','99')], 'unread', 'unread: held'),
 # CHECK42: its three mutants, S1 and N5
 ('42 A conversations counted by exact folder', [('l.head && sameOwner(l.head.cwd, head.cwd)).length','l.head && l.head.cwd === head.cwd).length')], 'ownerfold', 'one window for the two'),
 ('42 B every foreign conversation counted against one folder', [('l.head && sameOwner(l.head.cwd, head.cwd)).length','l.head && (inside(l.head.cwd) ? rankOf(l.head.cwd) : 0) < top).length')], 'twoforeign', 'each is explained'),
 ('42 C our standing window may hold a lock', [(' && standing((d) => inside(d) && rankOf(d) === top)) continue', ' && (standing((d) => inside(d) && rankOf(d) === top) || locks.some((l) => l.pid !== pid && rankOf(windowCwd(l.pid) ?? "") === top))) continue')], 'ourlock', 'the window that stands'),
 ('42 S1 ten minutes of the letter alone', [(' && age(st[k]) > STUCK\n', '\n')], 'opening2', 'an old letter'),
 ('42 S1 the day used up', [('if (/^(moving|none|two):/.test(k))','if (k.startsWith("moving:"))')], 'opening', 'the same state again'),
 ('42 N5 an unreadable outbox throws', [('try { if (lstatSync(BOX).isDirectory()) files = readdirSync(BOX).sort() } catch {}','if (lstatSync(BOX, { throwIfNoEntry: false })?.isDirectory()) files = readdirSync(BOX).sort()')], 'box000', 'the leader is told'),
 # ADDED 3: a pause of the turn a letter waits behind
 ('P the pause is not read', [('if (ms > 0) t.sleep =','if (0) t.sleep =')], 'pause', 'the log says until when'),
 ('P said at each look', [('if (o.slept === z.id) continue','')], 'pause', 'the log says until when'),
 ('P every pause told', [('if (z.until - now() > STUCK) notice(`pause', 'if (z.until > now()) notice(`pause')], 'pause', 'nobody is disturbed'),
 ('P no pause told', [('if (z.until - now() > STUCK) notice(`pause', 'if (0) notice(`pause')], 'pause', 'the leader is told'),
 ('P the owner reads the bridge\'s words to the leader', [('\tpause: "Le responsable Codex','\tpauses: "Le responsable Codex')], 't10', 'a long pause'),
 ('P the output is not read', [('else if (p?.type === "function_call_output" && p.call_id === t.sleep?.id) t.sleep = null','')], 'pause2', 'the output is there'),
 ('P the turn\'s end is not read', [('; t.sleep = null   // no pause lives past its turn','')], 'pause2', 'is over: nothing said'),
 # 5: never into another's conversation
 ('5 the team falls back on the root', [('a === LEADER && PROGRAM === "claude" ? 1 : 0','a === LEADER ? 1 : 0')], 't2', 'never in the leader'),
 ('5 a sub-folder of nobody is the leader\'s', [('(p === ROOT ? d === ROOT : d === p || String(d).startsWith(p + sep))','(d === p || String(d).startsWith(p + sep))')], 't4', 'a window there gets nothing'),
 ('5 nobody\'s folder a second choice of an agent', [('(p === ROOT ? d === ROOT : d === p || String(d).startsWith(p + sep))','(d === p || String(d).startsWith(p + sep))')], 't4b', 'not a second choice'),
 ('5 the log says nothing of it', [('if (why && (ownerOf(d) === AGENT || ownerOf(d) === undefined)) {', 'if (0) {')], 't4', 'the log says it'),
 ('5 the window need not stand', [('if (PROGRAM === "codex" && !served(pid) && !stands(pid)) rank = 0','')], 't5', 'nothing goes into it'),
 ('5 declared is not looked at', [('return as === null ? "what it declares cannot be read" : as && as !== AGENT ?','return 0 ?')], 't7', 'it declares itself'),
 ('5 any .comm is a project', [('if (existsSync(join(x, ".comm", "config.json"))) return x','if (existsSync(join(x, ".comm"))) return x')], 't7', 'an empty .comm'),
 ('5 a .comm of its own is not looked at', [('if (busOf(d) !== ROOT) return','if (0) return')], 't7', 'a .comm of its own'),
 ('5 the roster is read once', [('try { await refresh() } catch','try { } catch')], 't12', 'an expert added'),
 ('5 a moved folder is not seen', [('process.exit(75)','return')], 't12', 'it ends'),
 ('5 the leader back on Claude is still served', [('if (ME && PROGRAM !== "codex") return say(','if (0) return say(')], 't12', 'left where it is'),
 ('5 a Claude leader has a bridge', [('if (ME && PROGRAM !== "codex") die(','if (0) die(')], 't11', 'refused in words'),
 ('5 folder mode for a leader', [('if (ME && ANSWER === "folder") die(','if (0) die(')], 't11', 'refused for a leader'),
 # 5: the leader
 ('5 the leader has an outbox', [('if (ME) return   // a leader has no outbox: it writes by the bus','')], 't1', 'no outbox for the leader'),
 ('5 the leader is rung', [('if (PROGRAM === "codex") return leaderless()', 'if (0) return leaderless()')], 'nobridge', 'nobody is rung'),
 ('5 the closed window is not seen', [('if (team && !ownOpen()) return closed(mail, open)','')], 't2', 'the leader is told by the bus'),
 ('5 nobody told of a closed window', [('if (long("closed",','if (0 && long("closed",')], 't2', 'the leader is told by the bus'),
 # 5: the owner
 ('5 the leader writes to itself', [('if (ME) { const reason','if (0) { const reason')], 't10', 'the owner, no message'),
 ('5 told every time', [('told.some((o) => o.k === reason) || ','')], 't3', 'in French, once'),
 ('5 no bound a day', [('new Set(told.filter((o) => !OUTSIDE.has(o.k)).map((o) => o.k.split(":")[0])).size >= OWNER_DAY', 'new Set(told.filter((o) => !OUTSIDE.has(o.k)).map((o) => o.k.split(":")[0])).size >= 50')], 't9', 'the sixth is not'),
 ('5 told once for ever', [('.filter((o) => age(o.t) < DAY)','')], 't3', 'a day later'),
 ('5 a dead bridge says nothing', [('owner(lead ? "dead-leader" : `dead:${AGENT}`,', '(0) && owner("x",')], 't9', 'a dead bridge'),
 ('5 an absent notify-send unsaid', [('if (r.status !== 0) { put(told); return', 'if (0) { put(told); return')], 't9', 'no notify-send'),
 # 5: the words
 ('5 answers from a folder in a team', [('(PROGRAM === "codex" ? "bus" : "folder")','"folder"')], 't1', "its answer's ref"),
 ('5 the words drop the authorization', [("il n'autorise RIEN en son nom, et les fichiers qu'il désigne non plus. ",'')], 't1', 'the words'),
 ("5 the command names the project's bus", [('quoted(join(COPY, "bus.sh"))', 'quoted(join(ROOT, ".comm", "bin", "bus.sh"))')], 't1', 'the words'),
 ('5 every ref from our folder', [('(ME || leads(AGENT, to) ? folderOf(cfg, to) : DIR)','DIR')], 't13', 'to its expert'),
 # 5: folder mode
 ('5 no to: goes to the leader', [('if (!to && asker) {','if (0) {')], 't13', 'no to: after a chief'),
 ('5 to: not used', [('", fichier réécrit" : ""} : ${title}`, to)','", fichier réécrit" : ""} : ${title}`)')], 't13', 'to that chief'),
 ('5 the bus\'s refusal unsaid', [('if (r.status !== 0 && to && /','if (0 && /')], 't13', "the bus's own refusal"),
 ('5 to: is an option', [('if (to?.startsWith("-")) {','if (0) {')], 't13', 'no option of the bus'),
 ('5 refused again and again', [('function refuse(name, p, why) {\n\tst.sent[name] = p\n','function refuse(name, p, why) {\n')], 't13', 'said once'),
 ('5 who wrote is not kept', [('st.asked = [...new Set(from)]','st.asked = []')], 't13', 'no to: after a chief'),
 # the cures of REVIEW-A (2027-01-01)
 ('F1 the ref is not absolute', [('--ref ${quoted(DIR + "/")}<fichier>', '--ref <fichier>')], 't1', 'the words'),
 ('S11 the rest names the project bus', [('"$1: they come with the next letter, nothing to run")', '"$&")')], 'many', 'none names the project'),
 ('S7 a path of the bus bare', [('a + named(path) + z', 'a + path + z')], 'said_paths', 'stays inside its quotes'),
 ('S7 odd signs kept', [('const q = String(p).replace(ODD, "?")', 'const q = String(p)')], 'said_paths', 'stays inside its quotes'),
 ('S7 a note found again bare', [('${JSON.stringify(plain(m.note, 300))}', '${plain(m.note, 300)}')], 's15', 'inside quotes'),
 ('S7 a path found again as the sender wrote it', [('const pathOf = (m) => (m.refPath ?', 'const pathOf = (m) => (0 ?')], 'found', 'found again'),
 ('B1 no word', [('if (ME && lost && !o.said && !o.word) lostWord(o)', 'if (0) lostWord(o)')], 'lost', 'said in the leader'),
 ('B1 a word at each look', [('!o.said && !o.word) lostWord(o)', '!o.word) lostWord(o)')], 'lost', 'no chain'),
 ('B1 a word about a word', [('!o.said && !o.word) lostWord(o)', '!o.said) lostWord(o)')], 'lost', 'no chain'),
 ('B1 who wrote is not kept', [('\tst.out.at(-1).about = about\n', '')], 'lost', 'who wrote, which file'),
 ('B1 the owner told during a turn', [('if (ME && (running(last(o)) || running(T.there[0]))) continue', '')], 'longturn', 'a turn runs'),
 ('B1 one reason for both', [('notice(`${lost ? "gone" : "unseen"}:', 'notice(`unseen:')], 'longturn', 'its own reason'),
 ('B3 the declared one not first', [('if (declared.length) best = declared', '')], 'twin', 'goes first'),
 ('B3 equals are chosen between', [('if (best.length > 1) { twins = best; best = [] }', '')], 'twin', 'held, though'),
 ('B3 two declared chosen between', [('if (best.length > 1) { twins = best; best = [] }', '')], 'twin2', 'stand equal'),
 ('B3 two never told', [('return long("two", since) && notice(', 'return 0 && notice(')], 'twin', 'the owner is told'),
 ('B4 a failed turn inside the five', [('new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "full", "config", "stray"])', 'new Set(["dead-leader", "gone", "state", "no-bridge", "two", "full", "config", "stray"])')], 'outside', 'a failed turn is told'),
 ('B4 the leader dead inside the five', [('new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "full", "config", "stray"])', 'new Set(["failed", "gone", "state", "no-bridge", "two", "full", "config", "stray"])')], 'outside', 'bridge dead too'),
 ('B4 gone inside the five', [('new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "full", "config", "stray"])', 'new Set(["failed", "dead-leader", "state", "no-bridge", "two", "full", "config", "stray"])')], 'outside', 'a letter gone too'),
 ('B4 state inside the five', [('new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "full", "config", "stray"])', 'new Set(["failed", "dead-leader", "gone", "no-bridge", "two", "full", "config", "stray"])')], 'outside', 'a lost state too'),
 ('B4 those outside fill the five', [('new Set(told.filter((o) => !OUTSIDE.has(o.k)).map((o) => o.k.split(":")[0])).size >= OWNER_DAY', 'new Set(told.map((o) => o.k.split(":")[0])).size >= OWNER_DAY')], 'outside', 'do not count in the five'),
 ('S1 the whole pause counted', [('if (z.until - now() > STUCK) notice(`pause', 'if (z.ms > STUCK) notice(`pause')], 'short', '20 s left'),
 ('S1 a limit that ends in a moment', [('if (!ME || at - now() > STUCK) notice(', 'if (1) notice(')], 'short', 'free again in 100 s'),
 ('S1 a window just opened', [('if (long(k, since)) notice(', 'if (since.length && age(Math.min(...since)) > STUCK) notice(')], 'morning', 'just seen: the owner hears nothing'),
 ("S2 every held conversation's turns", [('const mine = best.flatMap((w) => w.ids.map((id) => files.get(id)?.[0])).filter((c) => c && headOf(c.f)?.rank === top)', 'const mine = [...files.values()].map((l) => l[0]).filter((c) => headOf(c.f)?.rank)')], 'visitor', "a visitor's failed turn"),
 ("S2 the inner project's turns", [('const mine = best.flatMap((w) => w.ids.map((id) => files.get(id)?.[0])).filter((c) => c && headOf(c.f)?.rank === top)', 'const mine = [...files.values()].map((l) => l[0]).filter((c) => headOf(c.f)?.rank)')], 'inner', 'does not hold'),
 ('S4 one reason for all the dead', [('`dead:${AGENT}`', '"dead"')], 't9', 'its own reason'),
 ('S4 off the roster is a failure', [('nothing to carry`); process.exit(0)', 'nothing to carry`); process.exit(2)')], 'units', 'ends clean'),
 ('S6 forgotten though not told', [('les prochains passent normalement.`)) { delete st.lost', 'les prochains passent normalement.`) | 1) { delete st.lost')], 'desktop', 'told by a later look'),
 ('S8 80 a day for a leader', [('ME ? 240 : 80', '80')], 'bounds', '80 letters in four hours'),
 ('S8 20 an hour for a leader', [('ME ? 40 : 20', '20')], 'bounds', 'the 40th of an hour'),
 ('S8 no hour said to the owner', [("attendent, rien n'est perdu. Le courrier reprend ${when(at)}.` : undefined", "attendent, rien n'est perdu.` : undefined")], 'bounds', 'at what hour'),
 ('S9 nobody told', [('owner("no-bridge", OWNED["no-bridge"])', '0')], 'nobridge', 'S9: the owner is told'),
 ('S9 the lock not looked at', [('if (!since.length || held) return', 'if (!since.length) return')], 'nobridge', 'holds its lock'),
 ('S9 told at once', [('if (long("nobridge", since)) owner(', 'if (1) owner(')], 'nobridge', 'not at once'),
 ('S10 the writer not named', [('const all = [...new Set(from)].filter(Boolean)', 'const all = []')], 'named_in_it', 'reads whose'),
 ('S10 a window at the wrong place is closed', [('{ stray = d; unnamed ||= why === UNNAMED }', '{}')], 't4', "not at the leader's place"),
 ('S10 born elsewhere not seen', [('const elsewhere = [...windows.values()].some((w) => !w.rank && !served(w.pid) && stands(w.pid))', 'const elsewhere = false')], 'born', 'not told to write'),
 ('N5 the bridge takes the names', [('if (AGENT === "owner" || AGENT.endsWith("-dead")) die', 'if (0) die')], 'own', 'by start.sh and by the bridge'),
 # the cures of CHECK-A (2027-01-02)
 ('F1 no window is remembered', [('stands(p) && declaredOf(p) === AGENT)) { st.named = true', 'false)) { st.named = true')], 'stays', 'its window closed'),
 ('F1 remembered and not acted on', [('!as && st.named ? UNNAMED : ""', '""')], 'stays', 'its window closed'),
 ('F1 not kept across a restart', [('{ st.named = true; keep() }', '{ st.named = true }')], 'stays', 'across a restart'),
 ('F1 only a window that holds a conversation', [('list("/proc").some((p) => /^\\d+$/.test(p) && stands(p) && declaredOf(p) === AGENT)', 'heldLocks().some((l) => stands(String(l.pid)) && declaredOf(l.pid) === AGENT)')], 'stays', 'only opening'),
 ('F1 any name counts, none too', [('stands(p) && declaredOf(p) === AGENT)) { st.named = true', 'stands(p))) { st.named = true')], 'stays', 'nobody ever declared'),
 ('F1 the owner reads of a wrong place', [('ME && unnamed ?', 'ME && 0 ?')], 'stays', 'letters wait'),
 ('F2 counted after it rings', [('try { put([...told, { k: reason, t: now() }]) } catch (e) {', 'try {} catch (e) {'), ('\t\tsay(`! told the owner', '\t\tput([...told, { k: reason, t: now() }])\n\t\tsay(`! told the owner')], 'uncounted', 'never at every look'),
 ('F2 a refused notice stays counted', [('if (r.status !== 0) { put(told); return', 'if (r.status !== 0) { return')], 'desktop', 'told by a later look'),
 ('F2 the dead unit hears all is well', [('if (process.argv.includes("--dead")) process.exitCode = 1', 'if (0) process.exitCode = 1')], 'uncounted', 'gets a failure back'),
 ('F3 the letter outlives its word', [('if (o.of) for (const x of st.out) if (x.mark === o.of && !x.seenAt) done(x)', '')], 'twice', 'not given to the next'),
 ('F3 the word outlives its letter', [('for (const x of st.out) if (x.of === o.mark && !x.seenAt) { done(x); delete o.said }', 'void 0')], 'twice', 'never a word after it'),
 ('F4 full inside the five', [('new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "full", "config", "stray"])', 'new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "config", "stray"])')], 'deaf', "the day's bound"),
 ('F4 two inside the five', [('new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "full", "config", "stray"])', 'new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "full", "config", "stray"])')], 'deaf', 'two equal windows'),
 ('F4 no bridge inside the five', [('new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "full", "config", "stray"])', 'new Set(["failed", "dead-leader", "gone", "state", "two", "full", "config", "stray"])')], 'deaf', 'with no bridge'),
 ('F5 each death takes a place', [('new Set(told.filter((o) => !OUTSIDE.has(o.k)).map((o) => o.k.split(":")[0])).size >= OWNER_DAY', 'told.filter((o) => !OUTSIDE.has(o.k)).length >= OWNER_DAY')], 'oneplace', 'still told'),
 ('F5 a broken config is a death each', [('if (broken) owner("config"', 'if (0) owner("config"')], 'oneplace', 'one reason for all'),
 ('F5 config inside the five', [('new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "full", "config", "stray"])', 'new Set(["failed", "dead-leader", "gone", "state", "no-bridge", "two", "full", "stray"])')], 'oneplace', 'one reason for all'),
 ('F6 a dead turn runs for ever', [(' && age(c.m) < UNSEEN   // a power cut', '   // a power cut')], 'powercut', 'no turn runs'),
 ('F7 two told once for ever', [('/^(moving|none|two):/', '/^(moving|none):/')], 'equal', 'told again'),
 ('note 8 once a day whatever happens', [('if (ME && st.failed) forget("failed"); ', '')], 'stops', 'the next stop is told'),
 ('note 11 the chief alone named', [('f.length < all.length ?', '0 ?')], 'both', 'both named'),
 ('found again: nothing kept of what it carried', [('lost.map((m) => String(m.from)), about)', 'lost.map((m) => String(m.from)), [])')], 'again2', 'who wrote and which file'),
 ('one wait does not end another', [('ended(...WAITS.filter((x) => x !== k))', 'ended()')], 'again2', 'start again'),
 ("S9 another's mail counts", [('return readJson(f).from === AGENT ? [statSync(f).mtimeMs] : []', 'return [statSync(f).mtimeMs]')], 'again2', 'says nothing'),
 ('C2 a stray window is told as a closed one', [('notice(`${stray ? "stray" : "closed"}:', 'notice(`closed:')], 'stays', 'told the same day'),
 ('C2 a stray window inside the five', [('"config", "stray"])', '"config"])')], 'stays', 'though five are used'),
 ('C2 closed does not say leader', [('Rouvrez-la avec la commande « leader » : le message', 'Rouvrez-la : le message')], 'stays', 'to open it with leader'),
 ('C3 a word withdrawn is a word said', [('{ done(x); delete o.said }', 'done(x)')], 'twice', 'lost there too'),
 ("C4 the server's conversation taken beside a nameless window", [('best = best.filter((w) => !served(w.pid))', '{}')], 'shared', 'is not taken'),
 ("C5 the leader's two told once for ever", [('if (ME) forget("two")', '')], 'equal', "the leader's, equal again"),
 # Codex's reviewer (`guardians`)
 ('guardian: the rule undone', [('const reviewers = guardians(', 'const reviewers = new Set() || guardians(')], 'gd1', 'no second conversation'),
 ('guardian: no limit', [(' && g.born - c.born <= GUARDIAN_MS', '')], 'gd5', 'born over 5 s after'),
 ("guardian: another process's", [('c.pid === g.pid && ', '')], 'gd7', 'two windows, held'),
 ('guardian: not one each', [(' && !had.has(c)', '')], 'gd3', 'before its reviewer is there'),
 ('guardian: a guardian explains one', [(' && !c.head?.guardian && !out.has(c)', '')], 'gd3', 'before its reviewer is there'),
 ('guardian: a reviewer left alone explains one', [('!c.head?.guardian && ', '')], 'gd4', 'explains none'),
 ('guardian: in the shared server too', [('guardians(each.filter((l) => !served(l.pid)))', 'guardians(each)')], 'gd8', 'counts there'),
 ('guardian: with its file, takes none', [('!(g.none || g.head?.guardian)', '!g.none')], 'gd4', 'still the one of that conversation'),
 ('guardian: no birth time, the time of writing taken', [('born: s.birthtimeMs }', 'born: s.birthtimeMs || s.mtimeMs }')], 'gd9', 'birth 0'),
 ('guardian: born before', [('c.born < g.born && g.born - c.born <= GUARDIAN_MS', 'Math.abs(g.born - c.born) <= GUARDIAN_MS')], 'gd10', 'born before the conversation'),
 ('guardian: born at the same instant', [('c.born < g.born', 'c.born <= g.born')], 'gd14', 'neither explains the other'),
 ('guardian: a reviewer with a file is not placed first', [('a.none - b.none || a.born - b.born', 'a.born - b.born')], 'gd12', 'born before that reviewer'),
 ('guardian: a reviewer with a file takes one with none', [('(g.none || !c.none) && ', '')], 'gd12', 'born before that reviewer'),
 ("guardian: not placed first (a sub-agent)", [('a.none - b.none || a.born - b.born', 'a.born - b.born')], 'gd13', "born before the sub-agent's reviewer"),
 ("guardian: takes one with none (a sub-agent)", [('(g.none || !c.none) && ', '')], 'gd13', "born before the sub-agent's reviewer"),
 ('the shared server blamed for every window', [('served(w.pid) ? ', 'true ? ')], 'g1', 'the shared server is not blamed'),
 ("guardian: a sub-agent's explains none", [('!c.head?.guardian && ', '!c.head?.sub && ')], 'gd6', "it is the sub-agent's"),
]
MS=[('K8 ten starts and no more', 'StartLimitIntervalSec=0', 'StartLimitIntervalSec=600', 'k8', 'K8:'),
 ('5 no OnFailure', 'OnFailure=$DEAD\n', '', 't15', 'OnFailure'),
 ('5 a roster change is a failure', 'SuccessExitStatus=75\n', '', 't15', 'without an alarm'),
 ('5 --all takes the Claude leader', '[ "${x##*:}" = codex ] && list="$list ${x%:*}"', 'list="$list ${x%:*}"', 't15', '--all leaves it out'),
 ('5 a second project takes the unit', 'if [ -f "$D/$U" ] && ! grep -qxF "WorkingDirectory=$P" "$D/$U"; then', 'if false; then', 't15', 'same folder name is refused'),
 ('5 a Claude leader is started', '''"$LEADER "*) echo "✗ '$WHAT' leads''', '''"nobody "*) echo "✗ '$WHAT' leads''', 't15', 'that is a Claude is refused'),
 ('5 a codex leader named alone is refused', '''case "$WHAT $R " in "$LEADER "*" $WHAT:codex "*) ;; "$LEADER "*)''', '''case " $R " in " $WHAT "*" $WHAT:codex "*) ;; " $WHAT "*)''', 't15', 'started by its name'),
 ('5 restarted though unchanged', 'if cmp -s "$D/$U.tmp" "$D/$U" &&', 'if false &&', 't15', 'nothing is restarted'),
 ('5 the service runs the source', '$N $COPY/bridge.mjs --root', '$N $H/bridge.mjs --root', 't15', 'runs the copy'),
 ('5 the service without the copy\'s bus', ' --bus $COPY/bus --codex', ' --codex', 't15', 'runs the copy'),
 ('S3 no sh fallback', '&& exit 0; f=', '; exit 0; f=', 'units', 'told by sh'),
 ('S3 sh tells at each restart', '] && exit 0; notify-send', ']; notify-send', 'units', 'by sh, once'),
 ('S4 who left keeps its service', '*) drop "$A"; systemctl --user daemon-reload', '*) : "$A"; systemctl --user daemon-reload', 'units', 'takes away'),
 ('S5 another project is stopped', '|| { echo "✗ $U serves another project whose folder has the same name, and is left', '|| true || { echo "✗ $U serves another project whose folder has the same name, and is left', 'units', "leaves the first's"),
 ('N2 no lock', 'flock -w 60 9', 'true', 'own', 'waits behind'),
 ('N3 a broken copy is taken', '[ "$(print_of "$BASE/$print")" != "$print" ]', 'false', 'own', 'put aside'),
 ('N3 a new copy from a broken one', '[ "$(print_of "$h")" = "${h##*/}" ] ||', 'true ||', 'own', 'no new one'),
 ('N3 not seen through a link', 'h=$(cd "$H" && pwd -P); case', 'h=$H; case', 'own', 'nor through a link'),
 ('N5 start.sh takes the names', 'owner|*-dead) echo', 'zz-none) echo', 'own', 'by start.sh and by the bridge'),
]
MS=[(n,[(a,b)],scen,words) for n,a,b,scen,words in MS]
args=sys.argv[1:]
check='--check' in args
if check: args.remove('--check')
out=None
if '--out' in args:
    k=args.index('--out'); out=args[k+1]; del args[k:k+2]
ALL=[(m,'BRIDGE') for m in M]+[(m,'START') for m in MS]
names=[m[0][0] for m in ALL]
unknown=[o for o in args if o not in names]
if unknown: sys.exit(f'no such mutant: {unknown}')
if len(set(names))!=len(names): sys.exit('two mutants have one name')
test=open(TEST).read()
listed=(re.search(r"^all='([^']*)'",test,re.M) or [0,''])[1].split()
starts=[(x.group(1),x.start()) for x in re.finditer(r'^(\w+)\(\) \{',test,re.M) if x.group(1) in listed]   # a scenario's text: up to the next one
bodies={n:test[a:(starts[i+1][1] if i+1<len(starts) else len(test))] for i,(n,a) in enumerate(starts)}
jobs=[]; missing={}   # (name, scenario, words, variable, mutated text) ; name -> why it cannot be played
for i,((name,subs,scen,words),var) in enumerate(ALL):
    s=src if var=='BRIDGE' else start
    for a,b in subs:
        k=s.count(a)
        if k!=1: missing[name]=f'{k} matches of {a[:70]!r}'; break
        s=s.replace(a,b)
    if name not in missing:
        if scen not in listed or scen not in bodies: missing[name]=f'no scenario {scen} in the suite'
        elif words.replace('"','\\"') not in bodies[scen]: missing[name]=f'scenario {scen} never says {words!r}'
    if args and name not in args: continue
    jobs.append((name,scen,words,var,s))
picked=[j[0] for j in jobs]
if check:
    for n in picked:
        if n in missing: print(f'NOT PLAYABLE {n}: {missing[n]}')
    bad=sum(n in missing for n in picked)
    print(f'{len(picked)} mutants, {bad} not playable')
    sys.exit(1 if bad else 0)
stamp='# '+hashlib.sha256((src+start+test+open(os.path.abspath(__file__)).read()).encode()).hexdigest()
done={}
if out and os.path.exists(out):
    old=open(out).read().split('\n')
    if old and old[0]==stamp:
        for l in old[1:]:
            c=l.split('\t')
            if len(c)==4 and c[3]=='.': done[c[1]]=c[0]
    else: os.unlink(out)
if out and not os.path.exists(out): open(out,'w').write(stamp+'\n')
lock=threading.Lock()
got={}
def note(verdict,name,line):
    with lock:
        got[name]=verdict
        print(line,flush=True)
        if out:
            with open(out,'a') as f: f.write(f'{verdict}\t{name}\t{line.replace(chr(9)," ")}\t.\n')
W=tempfile.mkdtemp(prefix='mutate-')
TREE=W+'/tree'; MUT=TREE+'/codex'
os.makedirs(MUT); os.makedirs(W+'/tmp'); shutil.copytree(REPO+'/bin',TREE+'/bin')
open(MUT+'/control.mjs','w').write(src)
def started(name,text):   # a copy of start.sh installs the programs beside it: a tree of its own
    t=f'{W}/{name}'; os.makedirs(t+'/codex'); shutil.copytree(REPO+'/bin',t+'/bin'); shutil.copy(REPO+'/install.mjs',t)
    open(t+'/codex/bridge.mjs','w').write(src); open(t+'/codex/start.sh','w').write(text)
    shutil.copy(H+'README.md',t+'/codex/')
    return t+'/codex/start.sh'
def run(env,scen):
    return subprocess.run(['timeout','90','sh',TEST,scen],env={**os.environ,'TMPDIR':W+'/tmp',**env},capture_output=True,text=True)
controls={}; guard={}
def control(scen):
    with lock: g=guard.setdefault(scen,threading.Lock())
    with g:
        if scen not in controls:
            r=run({'BRIDGE':MUT+'/control.mjs','START':started('c-'+scen,start)},scen)
            controls[scen]=r.returncode
            if r.returncode!=0: print(f'control: scenario {scen} is red on the UNCHANGED copy, exit {r.returncode}:\n{r.stdout}{r.stderr}',flush=True)
    return controls[scen]==0
def play(item):
    i,(name,scen,words,var,text)=item
    if name in done or name in missing: return
    if not control(scen): missing[name]=f'its control {scen} is red'; return
    if var=='BRIDGE': f=f'{MUT}/m{i}.mjs'; open(f,'w').write(text)
    else: f=started(f'm{i}',text)
    env={var:f}
    r=run(env,scen)
    fails=[l for l in r.stdout.splitlines() if 'FAIL' in l]
    red=r.returncode!=0 and any(words in l for l in fails)
    if not red and r.returncode not in (0,1): missing[name]=f'its run ended with {r.returncode}, no verdict'; return
    note('red' if red else 'GREEN',name,('red  ' if red else 'GREEN')+f' {name:44} {scen:8} {words}'+('' if red else f'  -> exit {r.returncode} {fails}'))
with ThreadPoolExecutor(2) as two: list(two.map(play,enumerate(jobs)))
shutil.rmtree(W)
verdicts={n:got.get(n,done.get(n)) for n in picked}
red=[n for n in picked if verdicts[n]=='red']; green=[n for n in picked if verdicts[n]=='GREEN']; not_played=[n for n in picked if verdicts[n] is None]
for n in green: print(f'GREEN, not red by its own arm: {n}')
for n in not_played: print(f'NOT PLAYED: {n}: {missing.get(n,"no result")}')
print(f'{len(picked)} mutants: {len(red)} red, {len(green)} not red by their own arm, {len(not_played)} NOT PLAYED ({len(done)} read from an earlier run)')
sys.exit(1 if green or not_played else 0)
