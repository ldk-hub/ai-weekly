import * as THREE from "three";

const DURATION = 22.5;

// North-bank pass looking across the river, with the 63 Building behind the show.
// Points follow the game's Seoul projection from Mapo toward the railway bridge.
const RIVER_PASS = [
  [-1173, 74, -279],
  [-1082, 69, -271],
  [-983, 64, -257],
  [-884, 63, -245],
  [-799, 70, -216],
  [-718, 80, -170],
];

export class HanRiverFestivalFlight {
  constructor() {
    this.curve = new THREE.CatmullRomCurve3(RIVER_PASS.map((point) => new THREE.Vector3(...point)));
    this.curve.arcLengthDivisions = 420;
    this.speed = this.curve.getLength() / DURATION;
    this.elapsed = 0;
    this.position = new THREE.Vector3();
    this.forward = new THREE.Vector3();
    this._ahead = new THREE.Vector3();
    this.update(0);
  }

  get progress() {
    return this.elapsed / DURATION;
  }

  update(dt) {
    this.elapsed = Math.min(DURATION, this.elapsed + dt);
    this.curve.getPointAt(this.progress, this.position);
    this.curve.getTangentAt(this.progress, this.forward);
    this.curve.getTangentAt(Math.min(1, this.progress + 0.045), this._ahead);
    const yawChange = this.forward.z * this._ahead.x - this.forward.x * this._ahead.z;
    this.bank = THREE.MathUtils.clamp(yawChange * 2.6, -0.22, 0.22);
  }
}
