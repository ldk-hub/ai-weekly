"use strict";

const fs = require("fs");
const path = require("path");

/**
 * 원자적 파일 쓰기: 임시 파일에 먼저 기록한 뒤 rename 하여
 * 실행 중단이나 크래시 시 기존 데이터 파일이 손상되지 않도록 보호합니다.
 */
function atomicWriteFileSync(filePath, content, encoding = "utf8") {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content, encoding);
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

function atomicWriteJson(filePath, data, space = 2) {
  const payload = space === 0 ? JSON.stringify(data) : JSON.stringify(data, null, space);
  atomicWriteFileSync(filePath, payload, "utf8");
}

module.exports = { atomicWriteFileSync, atomicWriteJson };
