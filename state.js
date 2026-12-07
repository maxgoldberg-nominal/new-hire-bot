const fs = require("fs");
const path = require("path");
const { config } = require("./config");

const file = path.resolve(config.stateFile);

function exists() {
  return fs.existsSync(file);
}

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return new Set(data.announced || []);
  } catch {
    return new Set();
  }
}

function save(announced) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ announced: [...announced], updatedAt: new Date().toISOString() }, null, 2));
  fs.renameSync(tmp, file);
}

module.exports = { file, exists, load, save };
