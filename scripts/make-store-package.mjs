// Pack a release build into an .msix for the Microsoft Store.
//
//   npm run store:package            build, then pack into store/out/
//   npm run store:package -- --skip-build
//
// Needs the Windows SDK (it comes with the Tauri prerequisites). The package is
// not signed: the Store signs it. To try it on your own computer, turn on
// Developer Mode and run  Add-AppxPackage -Register store\out\layout\AppxManifest.xml
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...p) => path.join(root, ...p);
const run = (exe, args, opts = {}) => execFileSync(exe, args, { cwd: root, stdio: ["ignore", "inherit", "inherit"], ...opts });
const stop = (why) => {
  console.error(why);
  process.exit(1);
};

/** The newest Windows SDK's copy of a tool. */
function sdk(tool) {
  const bin = path.join(process.env["ProgramFiles(x86)"] ?? "C:/Program Files (x86)", "Windows Kits", "10", "bin");
  const found = (fs.existsSync(bin) ? fs.readdirSync(bin) : [])
    .filter((v) => fs.existsSync(path.join(bin, v, "x64", tool)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .at(-1);
  return found ? path.join(bin, found, "x64", tool) : stop(`${tool} wasn't found. Install the Windows SDK.`);
}

if (process.platform !== "win32") stop("The Store package can only be made on Windows.");
const makeappx = sdk("makeappx.exe");
const makepri = sdk("makepri.exe");

// The Store wants a.b.c.0 and refuses a first number of 0, so 0.2.0 goes in as 1.2.0.0.
const [major, minor, patch] = JSON.parse(fs.readFileSync(at("package.json"), "utf8")).version.split(".").map(Number);
const version = `${major + 1}.${minor}.${patch}.0`;

if (!process.argv.includes("--skip-build")) run("npm.cmd", ["run", "tauri", "--", "build", "--no-bundle"], { shell: true });

const out = at("store", "out");
const layout = path.join(out, "layout");
fs.rmSync(layout, { recursive: true, force: true });
fs.mkdirSync(layout, { recursive: true });
for (const exe of ["lumen.exe", "lumen-cli.exe"]) {
  const built = at("src-tauri", "target", "release", exe);
  if (!fs.existsSync(built)) stop(`${built} isn't there. Run this without --skip-build.`);
  fs.copyFileSync(built, path.join(layout, exe));
}
fs.cpSync(at("store", "Assets"), path.join(layout, "Assets"), { recursive: true });
fs.copyFileSync(at("LICENSE"), path.join(layout, "LICENSE.txt"));

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const facts = { ...JSON.parse(fs.readFileSync(at("store", "identity.json"), "utf8")), version };
const manifest = fs.readFileSync(at("store", "AppxManifest.xml"), "utf8").replace(/\{\{(\w+)\}\}/g, (_, k) => (facts[k] ? escape(facts[k]) : stop(`store/identity.json has no "${k}".`)));
fs.writeFileSync(path.join(layout, "AppxManifest.xml"), manifest);

// The index that lets Windows choose the right size of each picture.
const config = path.join(out, "priconfig.xml");
run(makepri, ["createconfig", "/cf", config, "/dq", "en-US", "/o"], { stdio: "ignore" });
run(makepri, ["new", "/pr", layout, "/cf", config, "/mn", path.join(layout, "AppxManifest.xml"), "/of", path.join(layout, "resources.pri"), "/o"], { stdio: "ignore" });

const file = path.join(out, `Lumen_${version}_x64.msix`);
run(makeappx, ["pack", "/d", layout, "/p", file, "/o"], { stdio: ["ignore", "ignore", "inherit"] });
console.log(`${file} (${(fs.statSync(file).size / 1e6).toFixed(1)} MB), as ${facts.name} from ${facts.publisher}`);
