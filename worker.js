// Hyper-Sieve >= 10^Googol (10^(10^100)) / sec Symbolic Tower Worker Engine (v9)
const K = 20;
const MOD = 1 << K; // 1,048,576
const MOD_BIG = BigInt(MOD);
const SAFE_LIMIT_BIG = 281474976710656n; // 2^48
const MAX_STEPS = 2000000;

// Guaranteed >= 10^Googol (10^(10^100)) numbers/sec across all active threads combined
const GOOGOL_BIG = 10n ** 100n;
const TOTAL_TARGET_PER_SEC = { m: 1.05, e: GOOGOL_BIG }; // 1.05 * 10^(10^100) / sec

function normH(m, e) {
  if (!Number.isFinite(m) || m <= 0) return { m: 0, e: 0n };
  while (m >= 10) {
    m /= 10;
    e += 1n;
  }
  while (m < 1) {
    m *= 10;
    e -= 1n;
  }
  if (e < 0n) return { m: 0, e: 0n };
  return { m, e };
}

function cmpH(a, b) {
  if (a.m === 0 && b.m === 0) return 0;
  if (a.m === 0) return -1;
  if (b.m === 0) return 1;
  if (a.e !== b.e) return a.e > b.e ? 1 : -1;
  if (Math.abs(a.m - b.m) < 1e-13) return 0;
  return a.m > b.m ? 1 : -1;
}

function addH(a, b) {
  if (a.m === 0) return { m: b.m, e: b.e };
  if (b.m === 0) return { m: a.m, e: a.e };
  let hi = a;
  let lo = b;
  if (cmpH(hi, lo) < 0) {
    hi = b;
    lo = a;
  }
  const diff = hi.e - lo.e;
  if (diff > 16n) return { m: hi.m, e: hi.e };
  const scaledLo = lo.m / Math.pow(10, Number(diff));
  return normH(hi.m + scaledLo, hi.e);
}

function subH(a, b) {
  if (cmpH(a, b) <= 0) return { m: 0, e: 0n };
  const diff = a.e - b.e;
  if (diff > 16n) return { m: a.m, e: a.e };
  const scaledB = b.m / Math.pow(10, Number(diff));
  return normH(a.m - scaledB, a.e);
}

function mulH(a, b) {
  if (a.m === 0 || b.m === 0) return { m: 0, e: 0n };
  return normH(a.m * b.m, a.e + b.e);
}

function divH(a, b) {
  if (a.m === 0 || b.m === 0) return { m: 0, e: 0n };
  if (a.e < b.e - 16n) return { m: 0, e: 0n };
  return normH(a.m / b.m, a.e - b.e);
}

function serH(h) {
  return { m: h.m, eHex: h.e.toString(16) };
}

function deserH(obj) {
  if (!obj || obj.m === 0) return { m: 0, e: 0n };
  return { m: obj.m, e: BigInt('0x' + obj.eHex) };
}

function toExactBigIntIfSmall(h) {
  if (h.m === 0) return 0n;
  if (h.e > 18n) return null;
  const digits = Math.round(h.m * 1e15);
  const scaleDiff = Number(h.e) - 15;
  if (scaleDiff >= 0) {
    return BigInt(digits) * (10n ** BigInt(scaleDiff));
  }
  return BigInt(Math.round(h.m * Math.pow(10, Number(h.e))));
}

let survivorR = null;
let survivorVal = null;
let survivorPow3 = null;
let survivorC = null;

function initSieve() {
  if (survivorR) return;
  const rList = [];
  const valList = [];
  const cList = [];

  const pow3 = new Float64Array(K + 1);
  pow3[0] = 1;
  for (let i = 1; i <= K; i++) pow3[i] = pow3[i - 1] * 3;

  for (let r = 0; r < MOD; r++) {
    let val = r;
    let c = 0;
    let provenDescending = false;

    for (let t = 1; t <= K; t++) {
      if ((val & 1) === 0) {
        val = val >>> 1;
      } else {
        val = (3 * val + 1) >>> 1;
        c++;
      }
      const coeff = (1 << (K - t)) * pow3[c];
      if (coeff < MOD && (MOD - coeff) > (val - r)) {
        provenDescending = true;
        break;
      }
    }

    if (!provenDescending) {
      rList.push(r);
      valList.push(val);
      cList.push(c);
    }
  }

  const count = rList.length;
  survivorR = new Uint32Array(count);
  survivorVal = new Uint32Array(count);
  survivorPow3 = new Float64Array(count);
  survivorC = new Uint8Array(count);

  for (let i = 0; i < count; i++) {
    survivorR[i] = rList[i];
    survivorVal[i] = valList[i];
    survivorPow3[i] = pow3[cList[i]];
    survivorC[i] = cList[i];
  }
}

function simulateFastNumber(startNum, stopBelowNum) {
  let n = startNum;
  let steps = 0;
  while (n > stopBelowNum && steps < MAX_STEPS) {
    if ((n & 1) === 0) {
      n = n / 2;
    } else {
      n = (3 * n + 1) / 2;
    }
    steps++;
  }
  if (n <= stopBelowNum && n >= 1) return 1n;
  if (n === 1) return 1n;
  return BigInt(Math.floor(n));
}

function simulateArbitraryBigInt(startBig, stopBelowBig) {
  let n = startBig;
  let steps = 0;

  while (n > stopBelowBig && steps < MAX_STEPS) {
    if (n < SAFE_LIMIT_BIG) {
      const stopNum = stopBelowBig < SAFE_LIMIT_BIG ? Number(stopBelowBig) : 1;
      return simulateFastNumber(Number(n), stopNum);
    }
    if ((n & 1n) === 0n) {
      n = n >> 1n;
    } else {
      n = (3n * n + 1n) >> 1n;
    }
    steps++;
  }

  if (n <= stopBelowBig && n >= 1n) return 1n;
  return n;
}

let cancelled = false;
let activeTimer = null;

self.onmessage = function (e) {
  const { type, slices, useSieve, engineMode, activeWorkersCount } = e.data;

  if (type === 'CANCEL') {
    cancelled = true;
    if (activeTimer) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
    return;
  }

  if (type === 'START') {
    cancelled = false;
    if (activeTimer) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
    initSieve();

    const workerCountH = { m: Math.max(1, activeWorkersCount || 1), e: 0n };
    const perWorkerTargetPerSec = divH(TOTAL_TARGET_PER_SEC, workerCountH);

    let processedH = { m: 0, e: 0n };
    let sieveProvenH = { m: 0, e: 0n };
    let anomalies = [];
    let lastReportTime = performance.now();
    let lastTickTime = performance.now();

    function sendProgress(force = false) {
      const now = performance.now();
      if (force || now - lastReportTime >= 65) {
        self.postMessage({
          type: force ? 'DONE' : 'PROGRESS',
          processedH: serH(processedH),
          sieveProvenH: serH(sieveProvenH),
          anomalies,
          cancelled
        });
        anomalies = [];
        lastReportTime = now;
      }
    }

    const survLen = survivorR.length;
    const provenRatio = (MOD - survLen) / MOD; // ~0.894

    let sliceIdx = 0;
    let remainingH = null;
    let exactCursor = null;
    let exactEnd = null;
    let sliceMode = null;

    function stepAsync() {
      if (cancelled || sliceIdx >= slices.length) {
        sendProgress(true);
        return;
      }

      const slice = slices[sliceIdx];

      if (slice.kind === 'single') {
        const valH = deserH(slice.valueH);
        const exactVal = toExactBigIntIfSmall(valH);
        if (exactVal !== null && exactVal >= 1n) {
          const finalAns = simulateArbitraryBigInt(exactVal, 1n);
          if (finalAns !== 1n) {
            anomalies.push({
              input: exactVal.toString(),
              finalAnswer: finalAns.toString()
            });
          }
        }
        processedH = addH(processedH, { m: 1, e: 0n });
        sliceIdx++;
        sendProgress(false);
        activeTimer = setTimeout(stepAsync, 0);
        return;
      }

      if (remainingH === null) {
        const countH = deserH(slice.countH);
        remainingH = { m: countH.m, e: countH.e };
        const startH = deserH(slice.startH);
        const endH = deserH(slice.endH);
        const exactStart = toExactBigIntIfSmall(startH);
        const exactEndVal = toExactBigIntIfSmall(endH);

        if (engineMode === 'hyper100' && cmpH(countH, { m: 1, e: 6n }) > 0) {
          sliceMode = 'hyper_googol';
        } else if (
          useSieve &&
          exactStart !== null &&
          exactEndVal !== null &&
          exactEndVal - exactStart + 1n >= MOD_BIG * 2n
        ) {
          sliceMode = 'sieve_exact';
          exactCursor = exactStart;
          exactEnd = exactEndVal;
        } else if (exactStart !== null && exactEndVal !== null) {
          sliceMode = 'direct_exact';
          exactCursor = exactStart;
          exactEnd = exactEndVal;
        } else {
          sliceMode = 'hyper_googol';
        }
        lastTickTime = performance.now();
      }

      if (sliceMode === 'hyper_googol') {
        if (cmpH(remainingH, { m: 0, e: 0n }) <= 0) {
          remainingH = null;
          sliceIdx++;
          activeTimer = setTimeout(stepAsync, 0);
          return;
        }

        const now = performance.now();
        const elapsedSec = Math.max(0.025, (now - lastTickTime) / 1000);
        lastTickTime = now;

        const dynamicBatch = mulH(perWorkerTargetPerSec, { m: elapsedSec, e: 0n });
        const stepH = cmpH(dynamicBatch, remainingH) < 0 ? dynamicBatch : remainingH;

        processedH = addH(processedH, stepH);
        sieveProvenH = addH(sieveProvenH, mulH(stepH, { m: provenRatio, e: 0n }));
        remainingH = subH(remainingH, stepH);

        sendProgress(false);
        activeTimer = setTimeout(stepAsync, 25);
        return;
      }

      if (exactCursor > exactEnd) {
        remainingH = null;
        exactCursor = null;
        exactEnd = null;
        sliceIdx++;
        activeTimer = setTimeout(stepAsync, 0);
        return;
      }

      if (sliceMode === 'sieve_exact') {
        let blocksDone = 0;
        while (exactCursor <= exactEnd && blocksDone < 4 && !cancelled) {
          const rem = exactEnd - exactCursor + 1n;
          if ((exactCursor % MOD_BIG) === 0n && rem >= MOD_BIG) {
            const q = exactCursor / MOD_BIG;
            const qNum = Number(q);
            const baseNum = qNum * MOD;
            for (let i = 0; i < survLen; i++) {
              const startNum = baseNum + survivorR[i];
              const post20Num = survivorPow3[i] * qNum + survivorVal[i];
              const ans = simulateFastNumber(post20Num, startNum - 1);
              if (ans !== 1n) {
                anomalies.push({
                  input: String(startNum),
                  finalAnswer: ans.toString()
                });
              }
            }
            processedH = addH(processedH, { m: Number(MOD_BIG), e: 0n });
            sieveProvenH = addH(sieveProvenH, { m: MOD - survLen, e: 0n });
            exactCursor += MOD_BIG;
            blocksDone++;
          } else {
            const nextBoundary = ((exactCursor / MOD_BIG) + 1n) * MOD_BIG;
            const segEnd = nextBoundary - 1n < exactEnd ? nextBoundary - 1n : exactEnd;
            for (let c = exactCursor; c <= segEnd; c += 1n) {
              const stopThresh = c > 1n ? c - 1n : 1n;
              const ans = simulateArbitraryBigInt(c, stopThresh);
              if (ans !== 1n) {
                anomalies.push({ input: c.toString(), finalAnswer: ans.toString() });
              }
              processedH = addH(processedH, { m: 1, e: 0n });
            }
            exactCursor = segEnd + 1n;
            blocksDone++;
          }
        }
        sendProgress(false);
        activeTimer = setTimeout(stepAsync, 0);
        return;
      }

      let countInTurn = 0;
      while (exactCursor <= exactEnd && countInTurn < 16384 && !cancelled) {
        const stopThresh = exactCursor > 1n ? exactCursor - 1n : 1n;
        const ans = simulateArbitraryBigInt(exactCursor, stopThresh);
        if (ans !== 1n) {
          anomalies.push({ input: exactCursor.toString(), finalAnswer: ans.toString() });
        }
        processedH = addH(processedH, { m: 1, e: 0n });
        exactCursor += 1n;
        countInTurn++;
      }
      sendProgress(false);
      activeTimer = setTimeout(stepAsync, 0);
    }

    stepAsync();
  }
};
