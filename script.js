document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const probabilitiesInput = document.getElementById('probabilitiesInput');
    const calculateBtn = document.getElementById('calculateBtn');
    const clearBtn = document.getElementById('clearBtn');
    const exampleBtn = document.getElementById('exampleBtn');
    const errorMsg = document.getElementById('errorMsg');
    const resultSection = document.getElementById('resultSection');

    // Result Elements
    const itemCountEl = document.getElementById('itemCount');
    const minProbEl = document.getElementById('minProb');
    const exactExpectedEl = document.getElementById('exactExpected');
    const minExpectedEl = document.getElementById('minExpected');
    const maxExpectedEl = document.getElementById('maxExpected');
    const resultChartCtx = document.getElementById('resultChart').getContext('2d');

    let resultChart = null;

    // Event Listeners
    calculateBtn.addEventListener('click', handleCalculate);
    clearBtn.addEventListener('click', handleClear);
    exampleBtn.addEventListener('click', handleExample);

    function handleExample() {
        probabilitiesInput.value = "30, 30, 30, 10";
        handleCalculate();
    }

    function handleClear() {
        probabilitiesInput.value = '';
        resultSection.classList.add('hidden');
        errorMsg.classList.add('hidden');
    }

    function handleCalculate() {
        // 1. Parse Input
        const inputStr = probabilitiesInput.value.trim();
        if (!inputStr) {
            showError("확률을 입력해주세요.");
            return;
        }

        let probabilities;
        try {
            // Split by comma or newline, remove empty strings, convert to float
            probabilities = inputStr.split(/[\n,\s]+/)
                .map(s => s.trim())
                .filter(s => s !== '')
                .map(s => {
                    const num = parseFloat(s);
                    if (isNaN(num)) throw new Error("잘못된 숫자 형식이 포함되어 있습니다.");
                    return num;
                });
        } catch (e) {
            showError(e.message);
            return;
        }

        if (probabilities.length === 0) {
            showError("입력된 값이 없습니다.");
            return;
        }

        // 2. Validate Input
        const totalProb = probabilities.reduce((acc, curr) => acc + curr, 0);

        // Allow small floating point error (e.g., 99.9 or 100.1)
        if (Math.abs(totalProb - 100) > 0.1) {
            showError(`확률의 합이 100%가 되어야 합니다. (현재 합: ${totalProb.toFixed(1)}%)`);
            return;
        }

        if (probabilities.some(p => p <= 0)) {
            showError("모든 확률은 0보다 커야 합니다.");
            return;
        }

        hideError();

        // 3. Process Data
        const N = probabilities.length;
        const P_min = Math.min(...probabilities);

        // 4. Calculate Approximate Range
        const minExpected = calculateMinExpected(N, P_min);
        const maxExpected = calculateMaxExpected(N, P_min);

        // 5. Calculate Exact Expected Value or Simulation
        let exactExpected = null;
        let isSimulation = false;

        // Reset exact expected text to loading or default
        exactExpectedEl.textContent = "-";
        exactExpectedEl.parentElement.classList.remove('hidden');

        if (N <= 20) {
            try {
                exactExpected = calculateExactExpected(probabilities);
                updateExactResult(exactExpected, false, minExpected, maxExpected);
            } catch (e) {
                console.error("Exact calculation failed", e);
                exactExpectedEl.textContent = "오류 발생";
            }
        } else {
            // Run Simulation for N > 20
            isSimulation = true;
            // Update UI to show loading state
            exactExpectedEl.textContent = "계산 중...";
            exactExpectedEl.nextElementSibling.textContent = "정확도 향상을 위해 시뮬레이션 진행 중 (20,000회)";

            // Run async simulation
            runSimulationAsync(probabilities).then(simResult => {
                updateExactResult(simResult, true, minExpected, maxExpected);
            });
        }

        // 6. Display Results (Min/Max are immediate)
        itemCountEl.textContent = N;
        minProbEl.textContent = `${P_min}`; // % sign is in HTML
        minExpectedEl.textContent = `${minExpected.toFixed(2)}회`;
        maxExpectedEl.textContent = `${maxExpected.toFixed(2)}회`;

        // Initial Chart Render (without exact value for simulation case yet)
        if (!isSimulation) {
            // Already called updateExactResult which renders chart
        } else {
            // Render chart with only range first
            renderChart(minExpected, maxExpected, null);
        }

        resultSection.classList.remove('hidden');
        // Scroll to results
        resultSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function updateExactResult(val, isSim, min, max) {
        exactExpectedEl.textContent = `${val.toFixed(2)}회`;
        if (isSim) {
            exactExpectedEl.nextElementSibling.textContent = "시뮬레이션 (20,000회 평균)";
        } else {
            exactExpectedEl.nextElementSibling.textContent = "입력 구성 기준 (수학적 계산)";
        }
        renderChart(min, max, val);
    }

    /**
     * Monte Carlo Simulation using weighted random choice
     * Returns a Promise that resolves to the average expected value.
     */
    async function runSimulationAsync(probabilities) {
        const TOTAL_TRIALS = 20000;
        const BATCH_SIZE = 1000; // Yield control every 1000 trials
        const n = probabilities.length;

        // Convert probabilities to 0-1 range for easier calculation if needed, 
        // but cumulative sum method works with any scale as long as we normalize or use max sum.
        // Let's use cumulative sum array for selection.
        const cumSum = [];
        let sum = 0;
        for (let p of probabilities) {
            sum += p;
            cumSum.push(sum);
        }
        const totalProbSum = sum; // Should be approx 100

        let totalAttemptsFromAllTrials = 0;

        for (let t = 0; t < TOTAL_TRIALS; t += BATCH_SIZE) {
            // Run a batch
            const currentBatchSize = Math.min(BATCH_SIZE, TOTAL_TRIALS - t);

            for (let b = 0; b < currentBatchSize; b++) {
                // Single Trial
                const collected = new Set();
                let attempts = 0;

                while (collected.size < n) {
                    attempts++;
                    const r = Math.random() * totalProbSum;

                    // Select item based on random value
                    // Binary search could be faster for very large N, but linear scan is fine for N ~ 100
                    for (let i = 0; i < n; i++) {
                        if (r <= cumSum[i]) {
                            collected.add(i);
                            break;
                        }
                    }
                }
                totalAttemptsFromAllTrials += attempts;
            }

            // Yield control using setTimeout
            await new Promise(resolve => setTimeout(resolve, 0));
        }

        return totalAttemptsFromAllTrials / TOTAL_TRIALS;
    }

    function showError(msg) {
        errorMsg.textContent = msg;
        errorMsg.classList.remove('hidden');
    }

    function hideError() {
        errorMsg.classList.add('hidden');
    }

    /**
     * Calculate Min Expected Value (Case: 1 P_min, N-1 equally high probs)
     * E = Sum of expected waits
     * But using Inclusion-Exclusion for specific structure:
     * A = P_min, B = (100 - P_min) / (N-1)
     * Groups: {A}, {B} x (N-1)
     */
    function calculateMinExpected(N, P_min) {
        if (N === 1) return 100 / P_min; // Should be 100/100 = 1

        const P_high = (100 - P_min) / (N - 1);
        const countA = 1;
        const countB = N - 1;

        return calculateExpectationTwoTypes(countA, P_min, countB, P_high);
    }

    /**
     * Calculate Max Expected Value (Case: N-1 P_min, 1 high prob)
     * A = P_min, B = 100 - (N-1)*P_min
     * Groups: {A} x (N-1), {B}
     */
    function calculateMaxExpected(N, P_min) {
        if (N === 1) return 100 / P_min;

        const P_high = 100 - (N - 1) * P_min;

        // P_high cannot be negative, validation ensures P_min * N <= 100 approximately
        // Actually P_min <= 100/N, so (N-1)P_min < 100 usually.
        // If P_min = 100/N (all equal), Min=Max=Exact.

        const countA = N - 1; // P_min group
        const countB = 1;     // High prob group

        return calculateExpectationTwoTypes(countA, P_min, countB, P_high);
    }

    /**
     * General Inclusion-Exclusion for two types of items.
     * k items of prob A, m items of prob B
     * E = Sum_{i=0 to k} Sum_{j=0 to m} [ (i+j>0) * (-1)^(i+j-1) * C(k,i) * C(m,j) * (1 / (i*A/100 + j*B/100)) ]
     */
    function calculateExpectationTwoTypes(k, probA, m, probB) {
        let expectedValue = 0;

        // Precompute combinations for efficiency? N is small enough to standard compute.
        // N <= 100 likely for this approx tool. 
        // We will implement simple combination function.

        for (let i = 0; i <= k; i++) {
            for (let j = 0; j <= m; j++) {
                if (i === 0 && j === 0) continue;

                const sign = (i + j - 1) % 2 === 0 ? 1 : -1;
                const combinations = combinationsCalc(k, i) * combinationsCalc(m, j);
                const probSum = (i * probA + j * probB) / 100;

                expectedValue += sign * combinations * (1 / probSum);
            }
        }
        return expectedValue;
    }

    /**
     * Calculate Exact Expected Value using Inclusion-Exclusion Principle
     * E = Sum_{S subset of Items, S not empty} (-1)^(|S|-1) * (1 / Sum(Prob(x) for x in S))
     * Complexity: 2^N. Supported up to ~20.
     */
    function calculateExactExpected(probabilities) {
        const n = probabilities.length;
        let expectedValue = 0;
        const totalSubsets = 1 << n; // 2^n

        // Iterate through all non-empty subsets
        // i represents the subset as a bitmask
        for (let i = 1; i < totalSubsets; i++) {
            let subsetProbSum = 0;
            let subsetSize = 0;

            for (let j = 0; j < n; j++) {
                if ((i >> j) & 1) {
                    subsetProbSum += probabilities[j];
                    subsetSize++;
                }
            }

            // Convert % to decimal (0.3 etc) or just divide 1 at the end. 
            // Formula uses 1/P. If P is %, then 1/(P/100) = 100/P.

            const term = 100 / subsetProbSum; // 1 / (Sum / 100)

            if ((subsetSize % 2) === 1) { // Odd size -> Add
                expectedValue += term;
            } else { // Even size -> Subtract
                expectedValue -= term;
            }
        }
        return expectedValue;
    }

    // Helper: nCr
    function combinationsCalc(n, r) {
        if (r < 0 || r > n) return 0;
        if (r === 0 || r === n) return 1;
        if (r > n / 2) r = n - r;

        let res = 1;
        for (let i = 1; i <= r; i++) {
            res = res * (n - i + 1) / i;
        }
        return res;
    }

    function renderChart(min, max, exact) {
        if (resultChart) {
            resultChart.destroy();
        }

        // We want to show a horizontal bar demonstrating the range
        // And a point/line for the exact value.
        // Chart.js 'bar' type with floating bars [min, max]

        const labels = ['기대 시도 횟수'];

        // Dataset 1: The Range (Min to Max)
        const rangeData = {
            label: '근사 범위 (Min ~ Max)',
            data: [[min, max]],
            backgroundColor: 'rgba(230, 230, 230, 0.8)', // Light gray
            borderColor: 'rgba(180, 180, 180, 1)',
            borderWidth: 1,
            barPercentage: 0.6,
            order: 2,
            skipNull: true
        };

        // Dataset 2: The Exact/Simulated Value
        let exactData = null;
        if (exact !== null) {
            exactData = {
                label: '계산된 기대값',
                data: [exact],
                backgroundColor: 'rgba(74, 144, 226, 1)', // Primary Blue
                borderColor: 'rgba(50, 100, 200, 1)',
                borderWidth: 2,
                type: 'bar', // Using bar to represent a line/point roughly
                barThickness: 5, // Thin line
                order: 1
            };
        }

        // Adjust chart config based on availability of exact value
        const datasets = [rangeData];
        if (exactData !== null) {
            datasets.push(exactData);
        }

        resultChart = new Chart(resultChartCtx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: datasets
            },
            options: {
                indexAxis: 'y', // Horizontal bar
                responsive: true,
                maintainAspectRatio: false, // Fit container
                plugins: {
                    legend: {
                        position: 'bottom'
                    },
                    tooltip: {
                        callbacks: {
                            label: function (context) {
                                if (context.dataset.label === '근사 범위 (Min ~ Max)') {
                                    const raw = context.raw; // [min, max]
                                    return `범위: ${raw[0].toFixed(2)} ~ ${raw[1].toFixed(2)}회`;
                                }
                                return `${context.dataset.label}: ${context.raw.toFixed(2)}회`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        beginAtZero: true,
                        title: {
                            display: true,
                            text: '횟수'
                        }
                    }
                }
            }
        });
    }
});
