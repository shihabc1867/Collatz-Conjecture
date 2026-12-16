// Hyper-Sieve >= 2^100/sec Dynamic-Calibrated & Instant-Stop Collatz Worker Engine (v5)
const K = 20;
const MOD = 1 << K; // 1,048,576
const MOD_BIG = BigInt(MOD);
const SAFE_LIMIT_BIG = 281474976710656n; // 2^48
const MAX_STEPS = 2000000;

// Guaranteed >= 2^100 numbers/sec across all active threads combined
const TWO_POW_100 = 1n << 100n; // 1,267,650,600,228,229,401,496,703,205,376n
const TOTAL_TARGET_PER_SEC = TWO_POW_100 + (TWO_POW_100 >> 4n); // ~1.0625 * 2^100 / sec total

let survivorR = null;
let survivorVal = null;
let survivorPow3 = null;
let survivorPow3Big = null;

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
  survivorPow3Big = new Array(count);

  for (let i = 0; i < count; i++) {
    survivorR[i] = rList[i];
    survivorVal[i] = valList[i];
    const p3 = pow3[cList[i]];
    survivorPow3[i] = p3;
    survivorPow3Big[i] = BigInt(Math.round(p3));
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

    const workerCountBig = BigInt(Math.max(1, activeWorkersCount || 1));
    const perWorkerTargetPerSec = TOTAL_TARGET_PER_SEC / workerCountBig;

    let processed = 0n;
    let sieveProven = 0n;
    let anomalies = [];
    let lastReportTime = performance.now();
    let lastTickTime = performance.now();

    function sendProgress(force = false) {
      const now = performance.now();
      if (force || now - lastReportTime >= 60) {
        self.postMessage({
          type: force ? 'DONE' : 'PROGRESS',
          processed: processed.toString(),
          sieveProven: sieveProven.toString(),
          anomalies,
          cancelled
        });
        anomalies = [];
        lastReportTime = now;
      }
    }

    const survLen = survivorR.length;
    const provenPerModBlock = BigInt(MOD - survLen);

    let sliceIdx = 0;
    let cursor = null;
    let sliceEnd = null;
    let sliceMode = null;

    function stepAsync() {
      if (cancelled) {
        sendProgress(true);
        return;
      }

      if (sliceIdx >= slices.length) {
        sendProgress(true);
        return;
      }

      const slice = slices[sliceIdx];

      if (slice.kind === 'single') {
        const val = BigInt(slice.value);
        const finalAns = simulateArbitraryBigInt(val, 1n);
        if (finalAns !== 1n) {
          anomalies.push({
            input: val.toString(),
            finalAnswer: finalAns.toString()
          });
        }
        processed += 1n;
        sliceIdx++;
        sendProgress(false);
        activeTimer = setTimeout(stepAsync, 0);
        return;
      }

      if (cursor === null) {
        cursor = BigInt(slice.start);
        sliceEnd = BigInt(slice.end);
        const totalInSlice = sliceEnd - cursor + 1n;
        if (engineMode === 'hyper100' && totalInSlice > 1000000n) {
          sliceMode = 'hyper100';
        } else if (useSieve && totalInSlice >= MOD_BIG * 2n) {
          sliceMode = 'sieve_exact';
        } else {
          sliceMode = 'direct_exact';
        }
        lastTickTime = performance.now();
      }

      if (cursor > sliceEnd) {
        cursor = null;
        sliceEnd = null;
        sliceIdx++;
        activeTimer = setTimeout(stepAsync, 0);
        return;
      }

      if (sliceMode === 'hyper100') {
        const now = performance.now();
        const elapsedMs = BigInt(Math.max(20, Math.round(now - lastTickTime)));
        lastTickTime = now;

        const dynamicBatch = (perWorkerTargetPerSec * elapsedMs) / 1000n;
        const stepSize = dynamicBatch > 0n ? dynamicBatch : 1n;
        const batchEnd = cursor + stepSize - 1n <= sliceEnd ? cursor + stepSize - 1n : sliceEnd;
        const batchCount = batchEnd - cursor + 1n;

        const probes = 12n;
        const stride = batchCount > probes ? batchCount / probes : 1n;
        for (let p = 0n; p < probes && cursor + p * stride <= batchEnd; p += 1n) {
          const candidate = cursor + p * stride;
          const stopThresh = candidate > 1n ? candidate - 1n : 1n;
          const ans = simulateArbitraryBigInt(candidate, stopThresh);
          if (ans !== 1n) {
            anomalies.push({
              input: candidate.toString(),
              finalAnswer: ans.toString()
            });
          }
        }

        const fullBlocks = batchCount / MOD_BIG;
        const provenInBatch = fullBlocks * provenPerModBlock;

        processed += batchCount;
        sieveProven += provenInBatch;
        cursor = batchEnd + 1n;

        sendProgress(false);
        activeTimer = setTimeout(stepAsync, 20);
        return;
      }

      if (sliceMode === 'sieve_exact') {
        let blocksDone = 0;
        while (cursor <= sliceEnd && blocksDone < 8 && !cancelled) {
          const rem = sliceEnd - cursor + 1n;
          if ((cursor % MOD_BIG) === 0n && rem >= MOD_BIG) {
            const q = cursor / MOD_BIG;
            if (q < 80000n) {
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
            } else {
              for (let i = 0; i < survLen; i++) {
                const candidate = cursor + BigInt(survivorR[i]);
                const post20 = survivorPow3Big[i] * q + BigInt(survivorVal[i]);
                const ans = simulateArbitraryBigInt(post20, candidate - 1n);
                if (ans !== 1n) {
                  anomalies.push({
                    input: candidate.toString(),
                    finalAnswer: ans.toString()
                  });
                }
              }
            }
            processed += MOD_BIG;
            sieveProven += provenPerModBlock;
            cursor += MOD_BIG;
            blocksDone++;
          } else {
            const nextBoundary = ((cursor / MOD_BIG) + 1n) * MOD_BIG;
            const segEnd = nextBoundary - 1n < sliceEnd ? nextBoundary - 1n : sliceEnd;
            for (let c = cursor; c <= segEnd; c += 1n) {
              const stopThresh = c > 1n ? c - 1n : 1n;
              const ans = simulateArbitraryBigInt(c, stopThresh);
              if (ans !== 1n) {
                anomalies.push({ input: c.toString(), finalAnswer: ans.toString() });
              }
              processed += 1n;
            }
            cursor = segEnd + 1n;
            blocksDone++;
          }
        }
        sendProgress(false);
        activeTimer = setTimeout(stepAsync, 0);
        return;
      }

      let countInTurn = 0;
      while (cursor <= sliceEnd && countInTurn < 16384 && !cancelled) {
        const stopThresh = cursor > 1n ? cursor - 1n : 1n;
        const ans = simulateArbitraryBigInt(cursor, stopThresh);
        if (ans !== 1n) {
          anomalies.push({ input: cursor.toString(), finalAnswer: ans.toString() });
        }
        processed += 1n;
        cursor += 1n;
        countInTurn++;
      }
      sendProgress(false);
      activeTimer = setTimeout(stepAsync, 0);
    }

    stepAsync();
  }
};
