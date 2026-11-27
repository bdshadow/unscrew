#!/usr/bin/env bash
# Tests the packaging of the three plugins: manifest, skill -> generator -> workflow script, reference files.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib.sh"

REAL_PROJECT_DIR=$(get_real_project_dir)

check() {
  test_start "$1"
  if out=$(cd "$REAL_PROJECT_DIR" && node -e "$2" 2>&1); then
    test_pass
  else
    test_fail "$out"
  fi
}

check "the core plugin ships no reviewers and no review kinds" '
const fs=require("fs");
for(const d of ["reviewers","review-kinds"]) if(fs.existsSync("plugins/unscrew/"+d)) throw new Error("plugins/unscrew/"+d+" exists; reviewers and kinds belong to the reviewer plugins");
'

check "both reviewer plugins register with the same hook, and the README sample shows its command" '
const fs=require("fs");
const read=(n)=>fs.readFileSync("plugins/"+n+"/hooks/hooks.json","utf8");
const hooks=read("unscrew-opinionated-reviewers");
if(hooks!==read("unscrew-planning")) throw new Error("the two reviewer plugins hooks/hooks.json differ");
const command=JSON.parse(hooks).hooks.SessionStart[0].hooks[0].command;
if(!fs.readFileSync("plugins/unscrew/README.md","utf8").includes(JSON.stringify(command))) throw new Error("plugins/unscrew/README.md does not show the hook command "+command);
'

# Omitted deliberately, so the commit SHA is the version and every commit counts as an update.
check "plugin.json declares no version" '
for(const n of ["unscrew","unscrew-opinionated-reviewers","unscrew-planning"]){
  const p=JSON.parse(require("fs").readFileSync("plugins/"+n+"/.claude-plugin/plugin.json","utf8"));
  if("version" in p) throw new Error(n+" plugin.json declares a version; it must be omitted or bumped on every change");
}
'

# The generator is the only thing that launches the workflow, and the only path the skill still has to
# name — it derives the workflow script from its own location, so that one is checked where it lands.
check "the skill points at a generator that exists, which derives a workflow script that exists" '
const fs=require("fs");
const skill=fs.readFileSync("plugins/unscrew/skills/this/SKILL.md","utf8");
const paths=[...skill.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([A-Za-z0-9_.\/-]+\.(?:js|py))/g)].map(m=>m[1]);
const want="skills/this/reference/make-workflow.py";
if(!paths.includes(want)) throw new Error("SKILL.md never names ${CLAUDE_PLUGIN_ROOT}/"+want+" (found: "+paths.join(", ")+")");
for(const rel of new Set([...paths,"workflow/unscrew.js"])){
  const p="plugins/unscrew/"+rel;
  if(!fs.existsSync(p)) throw new Error("SKILL.md points at a path that does not exist: "+p);
}
'

# The runtime executes the generated workflow/unscrew.js, so a stale committed artifact runs OLD behaviour.
# verify.mjs also gates on this, but only when someone runs it; this makes drift a standalone committed-test failure.
check "the committed workflow script is in sync with its sources" '
require("child_process").execFileSync("node",["plugins/unscrew/workflow/build.mjs","--check"],{stdio:"pipe"});
'

check "every reference file a skill sends the reader to exists" '
const fs=require("fs"),path=require("path"),{execSync}=require("child_process");
const skills="plugins/unscrew/skills";
const withRefs=fs.readdirSync(skills).filter(s=>fs.existsSync(path.join(skills,s,"reference")));
if(!withRefs.length) throw new Error("no skill has a reference directory — the check would pass vacuously");
// Git-ignored files (e.g. a __pycache__/*.pyc left by running read-journal.py) are never shipped, so
// they cannot be "pointed at by nothing" the way a real unreferenced file is — same exclusion the
// git-tracking check below already applies.
const ignored=new Set(execSync("git ls-files -o -i --exclude-standard -- "+skills,{encoding:"utf8"}).split("\n").filter(Boolean));
// A reference/ file is reachable if the skill mentions it by path in ANY form (backtick,
// ${CLAUDE_PLUGIN_ROOT} command, .py, a subdir with a <placeholder> segment). Recurse subdirectories,
// and treat a mention of any path under a subdir (e.g. reference/envelope/<status>.md) as covering
// every file in that subdir — per-file coverage there is the envelope-sync test.
const walk=(d,base,out=[])=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);e.isDirectory()?walk(p,base,out):out.push(path.relative(base,p).split(path.sep).join("/"))}return out};
const bad=[];
let checked=0;
for(const skill of withRefs){
  const dir=path.join(skills,skill);
  const text=fs.readFileSync(path.join(dir,"SKILL.md"),"utf8");
  const mentioned=new Set([...text.matchAll(/reference\/[A-Za-z0-9_<>.\/-]+/g)].map(m=>m[0]));
  if(!mentioned.size){ bad.push(skill+": has a reference/ directory but names no reference files"); continue; }
  const referencedDirs=[...mentioned].filter(m=>m.slice(10).includes("/")).map(m=>m.slice(0,m.lastIndexOf("/")));
  const covered=(rel)=>mentioned.has(rel)||referencedDirs.some(d=>rel.startsWith(d+"/"));
  for(const m of mentioned) if(/\.md$/.test(m)&&!m.includes("<")&&!fs.existsSync(path.join(dir,m))) bad.push(skill+": names a missing reference file "+m);
  for(const rel of walk(path.join(dir,"reference"),dir)){ if(ignored.has(path.join(dir,rel).split(path.sep).join("/"))) continue; checked++; if(!covered(rel)) bad.push(skill+": "+rel+" is pointed at by nothing"); }
}
if(!checked) throw new Error("no reference files walked — the check would pass vacuously");
if(bad.length) throw new Error(bad.join("\n  "));
'

# The working tree is not what git ships. An untracked review kind or reviewer passes every
# content check and is simply absent for anyone who installs the plugin.
check "every file the plugin needs is tracked by git" '
const {execSync}=require("child_process"),fs=require("fs"),path=require("path");
const SCOPE="plugins/unscrew plugins/unscrew-opinionated-reviewers plugins/unscrew-planning .github/workflows tests";
const lines=(cmd)=>execSync(cmd,{encoding:"utf8"}).split("\n").filter(Boolean);
const tracked=new Set(lines("git ls-files -c "+SCOPE));
// `git add -N` puts a path in the index with no content, so ls-files reports it as tracked while
// `git commit` leaves it out of the commit entirely — the exact absent-for-consumers state.
const intentToAdd=lines("git diff-files --diff-filter=A --name-only -- "+SCOPE);
for(const f of intentToAdd) tracked.delete(f);
// Files git itself ignores (e.g. a __pycache__/*.pyc left by running read-journal.py locally) are
// never committed and never shipped, so they are not "needed" and must not fail this check.
const ignored=new Set(lines("git ls-files -o -i --exclude-standard -- "+SCOPE));
const walk=(d,out=[])=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);e.isDirectory()?walk(p,out):out.push(p)}return out};
const untracked=[];
for(const dir of ["plugins/unscrew","plugins/unscrew-opinionated-reviewers","plugins/unscrew-planning","tests"]){
  for(const f of walk(dir)) if(!tracked.has(f)&&!ignored.has(f)) untracked.push(f);
}
if(intentToAdd.length) throw new Error("staged with `git add -N`, so `git commit` will not include them:\n  "+intentToAdd.join("\n  ")+"\nRun `git add` on each.");
if(untracked.length) throw new Error("present locally but not tracked, so absent for anyone installing:\n  "+untracked.join("\n  "));
'

check "every reviewer a review kind lists resolves against the reviewer plugins alone" '
const fs=require("fs"),path=require("path"),{execFileSync}=require("child_process");
const namesIn=(rootFlags)=>{
  const argv=["plugins/unscrew/skills/this/reference/make-workflow.py","list","--plugin-root",path.resolve("plugins/unscrew-opinionated-reviewers"),"--plugin-root",path.resolve("plugins/unscrew-planning"),"--no-user-root",...rootFlags];
  const listed=JSON.parse(execFileSync("python3",argv,{encoding:"utf8"}));
  const slugs=[...Object.values(listed.categories).flat(),...listed.uncategorised].map(r=>r.slug);
  return new Set([...Object.keys(listed.categories),...slugs,...listed.masked]);
};
const scopes=[
  { kinds:"plugins/unscrew-opinionated-reviewers/review-kinds", names:namesIn([]), why:"a plugin must resolve on its own" },
  { kinds:"plugins/unscrew-planning/review-kinds", names:namesIn([]), why:"a plugin must resolve on its own" },
];
const bad=[];
let listed=0;
for(const {kinds,names,why} of scopes){
  if(!fs.existsSync(kinds)) throw new Error("missing review-kinds directory: "+kinds);
  const files=fs.readdirSync(kinds).filter(f=>f.endsWith(".json"));
  if(!files.length) throw new Error("no review kinds in "+kinds);
  for(const f of files){
    const p=path.join(kinds,f);
    let raw; try{ raw=JSON.parse(fs.readFileSync(p,"utf8")) }catch(e){ throw new Error(p+" is not valid JSON, so the run stops at discovery: "+e.message) }
    const entries=raw.reviewers||[];
    if(!entries.length) throw new Error("no reviewers listed in "+p);
    const shapeless=entries.filter(s=>typeof s!=="string"||!s.trim());
    if(shapeless.length) throw new Error(p+" has "+shapeless.length+" reviewer entry/entries that are not a slug string");
    for(const slug of entries){ listed++; if(slug!=="*"&&!names.has(slug)) bad.push(p+" -> "+slug+" ("+why+")") }
  }
}
if(bad.length) throw new Error("unresolvable reviewers:\n  "+bad.join("\n  "));
if(listed < 10) throw new Error("only "+listed+" reviewer entries found across all kinds — the check is passing vacuously");
'

print_summary
