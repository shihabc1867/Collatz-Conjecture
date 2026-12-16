// Turbo Collatz Conjecture Worker Engine
// 1) Mathematical 2^20 Congruence Sieve:
//    Precomputes 1,048,576 residue classes mod 2^20.
//    97.39% (1,021,248 classes) are proven strictly descending (N_t < N) for ALL q >= 1.
//    Remaining 2.61% (27,328 survivor classes) already start 20 steps deep: 3^c * q + val!
// 2) Hybrid Hardware uint53 + Unlimited BigInt Kernel:
//    Numbers < 2^48 run in native CPU registers (zero heap allocation).
//    Numbers >= 2^48 (including > 2^71 * 10^11, 1000+ digits) run bit-shifted BigInt
//    and drop into native uint53 hardware registers as soon as they descend below 2^48!

const K = 20;
const MOD = 1 << K; // 1,048,576
const MOD_BIG = BigInt(MOD);
const SAFE_LIMIT = 281474976710656; // 2^48 (so 3n+1 < 2^50 < Number.MAX_SAFE_INTEGER)
const SAFE_LIMIT_BIG = 281474976710656n;
const MAX_STEPS = 2000000;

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

// Fast native CPU-register trajectory for n < 2^48 with optional early-stop threshold
function simulateFastNumber(startNum, stopBelowNum) {
  let n = startNum;
  let steps = 0;
  while (n > stopBelowNum && steps < MAX_STEPS) {
    if ((n & 1) === 0) {
      // Divide by 2 (and strip trailing zeros up to 30 bits at once)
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

// Unlimited-precision BigInt trajectory that drops into simulateFastNumber below 2^48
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

self.onmessage = function (e) {
  const { type, slices, useSieve } = e.data;

  if (type === 'CANCEL') {
    cancelled = true;
    return;
  }

  if (type === 'START') {
    cancelled = false;
    initSieve();

    let processed = 0n;
    let sieveProven = 0n;
    let anomalies = [];
    let lastReportTime = performance.now();

    function maybeReport(force = false) {
      const now = performance.now();
      if (force || now - lastReportTime >= 90) {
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

    for (const slice of slices) {
      if (cancelled) break;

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
        maybeReport(false);
      } else if (slice.kind === 'range') {
        const start = BigInt(slice.start);
        const end = BigInt(slice.end);
        const totalInSlice = end - start + 1n;

        // If range is large enough (>= 2 * MOD) and sieve is enabled, use 2^20 Congruence Sieve
        if (useSieve && totalInSlice >= MOD_BIG * 2n) {
          // Align to first multiple of MOD >= start
          const firstBlockQ = (start + MOD_BIG - 1n) / MOD_BIG;
          const lastBlockQ = end / MOD_BIG; // exclusive upper block

          // 1. Prefix before first aligned 2^20 block
          const prefixEnd = firstBlockQ * MOD_BIG - 1n;
          for (let curr = start; curr <= prefixEnd; curr += 1n) {
            if (cancelled) break;
            const stopThresh = curr > 1n ? curr - 1n : 1n;
            const ans = simulateArbitraryBigInt(curr, stopThresh);
            if (ans !== 1n) {
              anomalies.push({ input: curr.toString(), finalAnswer: ans.toString() });
            }
            processed += 1n;
          }
          maybeReport(false);

          // 2. Full aligned 2^20 blocks (1,048,576 integers per block)
          const survLen = survivorR.length;
          const provenPerBlock = BigInt(MOD - survLen);

          for (let q = firstBlockQ; q < lastBlockQ; q += 1n) {
            if (cancelled) break;
            const blockBase = q * MOD_BIG;

            // Fast hardware path if blockBase * 3^20 fits safely under 2^48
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
              // Arbitrary precision BigInt path (handles 2^71 * 10^11 and 1000+ digit ranges!)
              for (let i = 0; i < survLen; i++) {
                const candidate = blockBase + BigInt(survivorR[i]);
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
            sieveProven += provenPerBlock;
            maybeReport(false);
          }

          // 3. Suffix after last aligned 2^20 block
          const suffixStart = lastBlockQ * MOD_BIG;
          for (let curr = suffixStart; curr <= end; curr += 1n) {
            if (cancelled) break;
            const stopThresh = curr > 1n ? curr - 1n : 1n;
            const ans = simulateArbitraryBigInt(curr, stopThresh);
            if (ans !== 1n) {
              anomalies.push({ input: curr.toString(), finalAnswer: ans.toString() });
            }
            processed += 1n;
          }
          maybeReport(false);
        } else {
          // Direct high-speed simulation for smaller ranges
          for (let curr = start; curr <= end; curr += 1n) {
            if (cancelled) break;
            const stopThresh = curr > 1n ? curr - 1n : 1n;
            const ans = simulateArbitraryBigInt(curr, stopThresh);
            if (ans !== 1n) {
              anomalies.push({ input: curr.toString(), finalAnswer: ans.toString() });
            }
            processed += 1n;
            if ((processed & 16383n) === 0n) {
              maybeReport(false);
            }
          }
          maybeReport(false);
        }
      }
    }

    maybeReport(true);
  }
};
