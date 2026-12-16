# Collatz Conjecture (Turbo Multi-Core PWA)

A mobile-installable Progressive Web App (PWA) for verifying the **Collatz Conjecture ($3n + 1$)** on massive ranges and arbitrary-precision positive integers (up to **6,000+ digits**, far beyond $2^{71} \times 10^{11}$).

## Turbo Architecture
1. **Multi-Core Parallel Worker Pool:** Automatically spawns up to 16 parallel `Web Worker` threads (`navigator.hardwareConcurrency`) so every CPU core works simultaneously without freezing the UI.
2. **$2^{20}$ Mathematical Congruence Sieve:** Precomputes $1,048,576$ residue classes mod $2^{20}$. Over **97.39%** ($1,021,248$ classes) are mathematically proven strictly descending ($N_t < N$) for every block, while the remaining **2.61%** ($27,328$ survivor classes) jump straight to step 20 ($3^c q + r_{20}$) for explicit verification.
3. **Hybrid Native `uint53` + Arbitrary-Precision `BigInt` Kernel:** Numbers below $2^{48}$ run in native CPU hardware registers (zero heap allocation); numbers above $2^{48}$ (including $2^{71} \times 10^{11}$ and $10^{500}+$) run bit-shifted `BigInt` arithmetic and drop into hardware registers as soon as they descend below $2^{48}$.
4. **O(1) Virtualized Serial Pagination:** Ranges of billions or trillions of integers consume zero extra RAM and paginate instantaneously.
