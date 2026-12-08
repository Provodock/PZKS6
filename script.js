// ==========================================
// 1. ЛЕКСЕР І ПАРСЕР (З ЛР №2 та ЛР №5)
// ==========================================
function parseExpression(str) {
    let pos = 0;
    const tokens = [];

    while (pos < str.length) {
        const char = str[pos];
        if (/\s/.test(char)) { pos++; continue; }

        if (/[a-zA-Z_]/.test(char)) {
            let val = '';
            while (pos < str.length && /[a-zA-Z0-9_]/.test(str[pos])) val += str[pos++];
            tokens.push({ type: 'Var', val });
        } else if (/[0-9]/.test(char) || (char === '.' && pos + 1 < str.length && /[0-9]/.test(str[pos + 1]))) {
            const start = pos;
            let raw = '';
            let dots = 0;
            while (pos < str.length && /[0-9.]/.test(str[pos])) {
                if (str[pos] === '.') {
                    dots++;
                    if (dots > 1) throw new Error(`Некоректне число біля позиції ${start}`);
                }
                raw += str[pos++];
            }
            tokens.push({ type: 'Num', val: parseFloat(raw), raw });
        } else if ('+-*/()'.includes(char)) {
            tokens.push({ type: 'Op', val: char });
            pos++;
        } else {
            throw new Error(`Невідомий символ '${char}' на позиції ${pos}`);
        }
    }

    let tPos = 0;
    const current = () => tokens[tPos];
    const consume = () => tokens[tPos++];

    function parseAddSub() {
        let node = parseMulDiv();
        while (current() && current().type === 'Op' && (current().val === '+' || current().val === '-')) {
            const op = consume().val;
            node = { type: 'Binary', val: op, left: node, right: parseMulDiv() };
        }
        return node;
    }

    function parseMulDiv() {
        let node = parseUnary();
        while (current() && current().type === 'Op' && (current().val === '*' || current().val === '/')) {
            const op = consume().val;
            node = { type: 'Binary', val: op, left: node, right: parseUnary() };
        }
        return node;
    }

    function parseUnary() {
        if (current() && current().type === 'Op' && (current().val === '+' || current().val === '-')) {
            const op = consume().val;
            const expr = parseUnary();
            if (op === '+') return expr;
            return { type: 'Unary', val: '-', expr };
        }
        return parsePrimary();
    }

    function parsePrimary() {
        const tok = consume();
        if (!tok) throw new Error('Неочікуваний кінець виразу');
        if (tok.type === 'Num' || tok.type === 'Var') return tok;
        if (tok.type === 'Op' && tok.val === '(') {
            const node = parseAddSub();
            if (!current() || consume().val !== ')') throw new Error("Пропущена закриваюча дужка ')'");
            return node;
        }
        throw new Error(`Неочікуваний токен '${tok.val}'`);
    }

    const ast = parseAddSub();
    if (tPos < tokens.length) throw new Error(`Неочікуваний токен '${current().val}'`);
    return ast;
}

// ==========================================
// 2. СПРОЩУВАЧ ТА ПОШУК ДІЛЕННЯ НА НУЛЬ (З ЛР №2 та ЛР №5)
// ==========================================
const cloneNode = (n) => JSON.parse(JSON.stringify(n));
const isNum = (n) => n && n.type === 'Num';
const isZero = (n) => isNum(n) && Math.abs(n.val) < 1e-12;
const isOne = (n) => isNum(n) && Math.abs(n.val - 1) < 1e-12;
const isOpNode = (n) => n && (n.type === 'Binary' || n.type === 'Unary');

function getChildren(node) {
    if (!node) return [];
    if (node.type === 'Binary') return [node.left, node.right];
    if (node.type === 'Unary') return [node.expr];
    return [];
}

function makeNum(v) {
    const clean = Math.abs(v) < 1e-12 ? 0 : Number(v.toFixed(10));
    return { type: 'Num', val: clean, raw: String(clean) };
}

function stripMeta(n) {
    if (!n) return n;
    if (n.type === 'Num') return { type: 'Num', val: n.val };
    if (n.type === 'Var') return { type: 'Var', val: n.val };
    if (n.type === 'Unary') return { type: 'Unary', val: n.val, expr: stripMeta(n.expr) };
    if (n.type === 'Binary') return { type: 'Binary', val: n.val, left: stripMeta(n.left), right: stripMeta(n.right) };
    return n;
}

function areNodesEqual(a, b) {
    return JSON.stringify(stripMeta(a)) === JSON.stringify(stripMeta(b));
}

function astToParenString(node) {
    if (!node) return '';
    if (node.type === 'Num') return node.raw ?? String(node.val);
    if (node.type === 'Var') return node.val;
    if (node.type === 'Unary') return `(-${astToParenString(node.expr)})`;
    if (node.type === 'DivZero') return `(${astToParenString(node.left)} / 0)`;
    if (node.type === 'Binary') return `(${astToParenString(node.left)} ${node.val} ${astToParenString(node.right)})`;
    return '';
}

function prec(node) {
    if (!node || node.type === 'Num' || node.type === 'Var') return 4;
    if (node.type === 'Unary') return 3;
    if (node.val === '*' || node.val === '/') return 2;
    return 1;
}

function astToCleanString(node) {
    if (!node) return '';
    if (node.type === 'Num') return node.raw ?? String(node.val);
    if (node.type === 'Var') return node.val;
    if (node.type === 'Unary') {
        const s = astToCleanString(node.expr);
        return prec(node.expr) < 3 ? `-(${s})` : `-${s}`;
    }
    const p = prec(node);
    const lp = prec(node.left);
    const rp = prec(node.right);
    const ls = lp < p ? `(${astToCleanString(node.left)})` : astToCleanString(node.left);
    const needRightParen = rp < p || (rp === p && (node.val === '-' || node.val === '/'));
    const rs = needRightParen ? `(${astToCleanString(node.right)})` : astToCleanString(node.right);
    return `${ls}${node.val}${rs}`;
}

function simplifyOnce(node, foldConstants) {
    if (!node || node.type === 'Num' || node.type === 'Var' || node.type === 'DivZero') {
        return cloneNode(node);
    }

    if (node.type === 'Unary') {
        const expr = simplifyOnce(node.expr, foldConstants);
        if (node.val === '-' && expr.type === 'Unary' && expr.val === '-') return expr.expr;
        if (isZero(expr)) return makeNum(0);
        if (foldConstants && isNum(expr)) return makeNum(-expr.val);
        return { type: 'Unary', val: '-', expr };
    }

    if (node.type === 'Binary') {
        const origRight = cloneNode(node.origRight ?? node.right);
        const left = simplifyOnce(node.left, foldConstants);
        const right = simplifyOnce(node.right, foldConstants);
        const op = node.val;

        if (foldConstants && isNum(left) && isNum(right)) {
            if (op === '+') return makeNum(left.val + right.val);
            if (op === '-') return makeNum(left.val - right.val);
            if (op === '*') return makeNum(left.val * right.val);
            if (op === '/') {
                if (isZero(right)) return { type: 'DivZero', left, right, origRight };
                return makeNum(left.val / right.val);
            }
        }

        if (op === '+') {
            if (isZero(left)) return right;
            if (isZero(right)) return left;
        } else if (op === '-') {
            if (isZero(right)) return left;
            if (areNodesEqual(left, right)) return makeNum(0);
            if (isZero(left)) return { type: 'Unary', val: '-', expr: right };
        } else if (op === '*') {
            if (isZero(left) || isZero(right)) return makeNum(0);
            if (isOne(left)) return right;
            if (isOne(right)) return left;
        } else if (op === '/') {
            if (isZero(right)) return { type: 'DivZero', left, right, origRight };
            if (isOne(right)) return left;
            if (isZero(left)) return makeNum(0);
        }

        const res = { type: 'Binary', val: op, left, right };
        if (op === '/') res.origRight = origRight;
        return res;
    }

    return cloneNode(node);
}

function fullSimplify(ast, foldConstants = false) {
    let curr = cloneNode(ast);
    let prev = '';
    for (let i = 0; i < 20; i++) {
        const serialized = JSON.stringify(curr);
        if (serialized === prev) break;
        prev = serialized;
        curr = simplifyOnce(curr, foldConstants);
    }
    return curr;
}

function findDivisionByZero(node, list = []) {
    if (!node) return list;
    if (node.type === 'DivZero') {
        list.push({
            numerator: astToParenString(node.left),
            originalDenominator: astToParenString(node.origRight),
            simplifiedDenominator: astToParenString(node.right)
        });
        return list;
    }
    if (node.type === 'Binary') {
        findDivisionByZero(node.left, list);
        findDivisionByZero(node.right, list);
    } else if (node.type === 'Unary') {
        findDivisionByZero(node.expr, list);
    }
    return list;
}

function evalAstNumeric(node, env) {
    if (node.type === 'Num') return node.val;
    if (node.type === 'Var') {
        if (!(node.val in env)) env[node.val] = 1.73 + Object.keys(env).length * 2.13;
        return env[node.val];
    }
    if (node.type === 'Unary') return -evalAstNumeric(node.expr, env);
    const l = evalAstNumeric(node.left, env);
    const r = evalAstNumeric(node.right, env);
    if (node.val === '+') return l + r;
    if (node.val === '-') return l - r;
    if (node.val === '*') return l * r;
    if (node.val === '/') return l / r;
    return 0;
}

// ==========================================
// 3. ОПТИМІЗАТОРИ ДЕРЕВ (ЛР №2, ЛР №3 ТА ЗВАЖЕНИЙ ЛР №6)
// ==========================================
function getDepth(node) {
    if (!node || node.type === 'Num' || node.type === 'Var') return 0;
    if (node.type === 'Unary') return getDepth(node.expr) + 1;
    return Math.max(getDepth(node.left), getDepth(node.right)) + 1;
}

function getWeightedDepth(node, config) {
    if (!node || node.type === 'Num' || node.type === 'Var') return 0;
    const rw = config.tRead + config.tWrite;
    if (node.type === 'Unary') return getWeightedDepth(node.expr, config) + config.latencies['-'] + rw;
    return Math.max(getWeightedDepth(node.left, config), getWeightedDepth(node.right, config)) + config.latencies[node.val] + rw;
}

function collectAdditive(node, sign, out) {
    if (node.type === 'Binary' && node.val === '+') {
        collectAdditive(node.left, sign, out);
        collectAdditive(node.right, sign, out);
    } else if (node.type === 'Binary' && node.val === '-') {
        collectAdditive(node.left, sign, out);
        collectAdditive(node.right, -sign, out);
    } else if (node.type === 'Unary' && node.val === '-') {
        collectAdditive(node.expr, -sign, out);
    } else {
        out.push({ pos: sign === 1, node });
    }
}

function collectMultiplicative(node, inverted, out) {
    if (node.type === 'Binary' && node.val === '*') {
        collectMultiplicative(node.left, inverted, out);
        collectMultiplicative(node.right, inverted, out);
    } else if (node.type === 'Binary' && node.val === '/') {
        collectMultiplicative(node.left, inverted, out);
        collectMultiplicative(node.right, !inverted, out);
    } else {
        out.push({ pos: !inverted, node });
    }
}

function mergePair(a, b, mainOp, dualOp, metricFn) {
    let pos, node;
    if (a.pos && b.pos) { pos = true; node = { type: 'Binary', val: dualOp, left: a.node, right: b.node }; }
    else if (a.pos && !b.pos) { pos = true; node = { type: 'Binary', val: mainOp, left: a.node, right: b.node }; }
    else if (!a.pos && b.pos) { pos = true; node = { type: 'Binary', val: mainOp, left: b.node, right: a.node }; }
    else { pos = false; node = { type: 'Binary', val: dualOp, left: a.node, right: b.node }; }
    return { w: metricFn(node), pos, node };
}

// Стратегія ЛР №2 (попарне балансування за висотою зі збереженням порядку рівних)
function combineLab2(items, mainOp, dualOp, isMul) {
    let pool = items.map(it => ({ w: getDepth(it.node), pos: it.pos, node: it.node }));
    while (pool.length > 1) {
        const minH = Math.min(...pool.map(x => x.w));
        if (pool.every(x => x.w === minH)) {
            const next = [];
            for (let i = 0; i < pool.length; i += 2) {
                if (i + 1 < pool.length) next.push(mergePair(pool[i], pool[i + 1], mainOp, dualOp, getDepth));
                else next.push(pool[i]);
            }
            pool = next;
        } else {
            const indexed = pool.map((item, idx) => ({ idx, w: item.w })).sort((a, b) => a.w - b.w || a.idx - b.idx);
            const [i1, i2] = [indexed[0].idx, indexed[1].idx].sort((a, b) => a - b);
            pool[i1] = mergePair(pool[i1], pool[i2], mainOp, dualOp, getDepth);
            pool.splice(i2, 1);
        }
    }
    const res = pool[0];
    if (!res.pos) {
        return isMul
            ? { type: 'Binary', val: '/', left: makeNum(1), right: res.node }
            : { type: 'Unary', val: '-', expr: res.node };
    }
    return res.node;
}

// Стратегія ЛР №3 (комутативна, пріоритет додатних) або ЛР №6 (зважена за реальними тактами ПКС)
function combineCommutativeOrWeighted(items, mainOp, dualOp, isMul, metricFn) {
    const pool = items.map(it => ({ w: metricFn(it.node), pos: it.pos, node: it.node }));
    while (pool.length > 1) {
        pool.sort((a, b) => (a.w - b.w) || (Number(b.pos) - Number(a.pos)));
        const first = pool.shift();
        const second = pool.shift();
        pool.push(mergePair(first, second, mainOp, dualOp, metricFn));
    }
    const res = pool[0];
    if (!res.pos) {
        return isMul
            ? { type: 'Binary', val: '/', left: makeNum(1), right: res.node }
            : { type: 'Unary', val: '-', expr: res.node };
    }
    return res.node;
}

function optimizeASTByMode(node, mode, config) {
    if (!node || node.type === 'Num' || node.type === 'Var') return cloneNode(node);

    const metricFn = mode === 'weighted'
        ? (n) => getWeightedDepth(n, config)
        : getDepth;

    const combine = (items, mainOp, dualOp, isMul) =>
        mode === 'lab2'
            ? combineLab2(items, mainOp, dualOp, isMul)
            : combineCommutativeOrWeighted(items, mainOp, dualOp, isMul, metricFn);

    if (node.type === 'Unary') {
        const terms = [];
        collectAdditive(node, 1, terms);
        if (terms.length > 1 || terms[0].pos) {
            return combine(terms.map(t => ({ pos: t.pos, node: optimizeASTByMode(t.node, mode, config) })), '-', '+', false);
        }
        return { type: 'Unary', val: '-', expr: optimizeASTByMode(node.expr, mode, config) };
    }

    if (node.type === 'Binary') {
        if (node.val === '+' || node.val === '-') {
            const terms = [];
            collectAdditive(node, 1, terms);
            return combine(terms.map(t => ({ pos: t.pos, node: optimizeASTByMode(t.node, mode, config) })), '-', '+', false);
        }
        if (node.val === '*' || node.val === '/') {
            const factors = [];
            collectMultiplicative(node, false, factors);
            return combine(factors.map(f => ({ pos: f.pos, node: optimizeASTByMode(f.node, mode, config) })), '/', '*', true);
        }
    }
    return cloneNode(node);
}

// ==========================================
// 4. ГЕНЕРАТОР ДИСТРИБУТИВНИХ ФОРМ (З ЛР №4)
// ==========================================
function normalizeSigns(node) {
    if (!node || node.type === 'Num' || node.type === 'Var') return cloneNode(node);

    if (node.type === 'Unary') {
        const arg = normalizeSigns(node.expr);
        if (arg.type === 'Unary' && arg.val === '-') return arg.expr;
        if (arg.type === 'Binary' && arg.val === '+') {
            return normalizeSigns({
                type: 'Binary', val: '-',
                left: { type: 'Unary', val: '-', expr: arg.left },
                right: arg.right
            });
        }
        if (arg.type === 'Binary' && arg.val === '-') {
            return normalizeSigns({ type: 'Binary', val: '-', left: arg.right, right: arg.left });
        }
        return { type: 'Unary', val: '-', expr: arg };
    }

    const L = normalizeSigns(node.left);
    const R = normalizeSigns(node.right);
    const op = node.val;

    if (op === '+' && R.type === 'Unary' && R.val === '-') {
        return { type: 'Binary', val: '-', left: L, right: R.expr };
    }
    if (op === '-' && R.type === 'Unary' && R.val === '-') {
        return { type: 'Binary', val: '+', left: L, right: R.expr };
    }
    if (op === '-' && R.type === 'Binary' && (R.val === '+' || R.val === '-')) {
        return normalizeSigns({
            type: 'Binary',
            val: R.val === '+' ? '-' : '+',
            left: { type: 'Binary', val: '-', left: L, right: R.left },
            right: R.right
        });
    }
    if (op === '+' && R.type === 'Binary' && (R.val === '+' || R.val === '-')) {
        return normalizeSigns({
            type: 'Binary',
            val: R.val,
            left: { type: 'Binary', val: '+', left: L, right: R.left },
            right: R.right
        });
    }
    if (op === '*' || op === '/') {
        const lNeg = L.type === 'Unary' && L.val === '-';
        const rNeg = R.type === 'Unary' && R.val === '-';
        if (lNeg && rNeg) return { type: 'Binary', val: op, left: L.expr, right: R.expr };
        if (rNeg) return { type: 'Unary', val: '-', expr: { type: 'Binary', val: op, left: L, right: R.expr } };
        if (lNeg) return { type: 'Unary', val: '-', expr: { type: 'Binary', val: op, left: L.expr, right: R } };
    }

    return { type: 'Binary', val: op, left: L, right: R };
}

function extractRawAdditiveTerms(node, sign = 1, list = []) {
    if (node.type === 'Binary' && (node.val === '+' || node.val === '-')) {
        extractRawAdditiveTerms(node.left, sign, list);
        extractRawAdditiveTerms(node.right, node.val === '+' ? sign : -sign, list);
    } else if (node.type === 'Unary' && node.val === '-') {
        extractRawAdditiveTerms(node.expr, -sign, list);
    } else {
        list.push({ sign, node: cloneNode(node) });
    }
    return list;
}

function rebuildAdditive(terms) {
    let acc = terms[0].sign === -1
        ? { type: 'Unary', val: '-', expr: terms[0].node }
        : terms[0].node;
    for (let i = 1; i < terms.length; i++) {
        acc = {
            type: 'Binary',
            val: terms[i].sign === -1 ? '-' : '+',
            left: acc,
            right: terms[i].node
        };
    }
    return acc;
}

function shortTag(node) {
    const s = astToCleanString(node);
    return s.length > 10 ? '...' : s;
}

function getSingleStepDistributions(ast) {
    const results = [];

    function traverse(node, replaceFn) {
        if (node.type === 'Binary') {
            const { val: op, left: L, right: R } = node;

            // Ліва дистрибутивність: X * (A ± B)
            if (op === '*' && R.type === 'Binary' && (R.val === '+' || R.val === '-')) {
                const terms = extractRawAdditiveTerms(R).map(t => ({
                    sign: t.sign,
                    node: { type: 'Binary', val: '*', left: cloneNode(L), right: t.node }
                }));
                results.push({
                    ast: normalizeSigns(replaceFn(rebuildAdditive(terms))),
                    rule: `D(${shortTag(L)}*(...))`
                });
            }

            // Права дистрибутивність: (A ± B) * X
            if (op === '*' && L.type === 'Binary' && (L.val === '+' || L.val === '-')) {
                const terms = extractRawAdditiveTerms(L).map(t => ({
                    sign: t.sign,
                    node: { type: 'Binary', val: '*', left: t.node, right: cloneNode(R) }
                }));
                results.push({
                    ast: normalizeSigns(replaceFn(rebuildAdditive(terms))),
                    rule: `D((...)*${shortTag(R)})`
                });
            }

            // Дистрибутивність ділення: (A ± B) / X
            if (op === '/' && L.type === 'Binary' && (L.val === '+' || L.val === '-')) {
                const terms = extractRawAdditiveTerms(L).map(t => ({
                    sign: t.sign,
                    node: { type: 'Binary', val: '/', left: t.node, right: cloneNode(R) }
                }));
                results.push({
                    ast: normalizeSigns(replaceFn(rebuildAdditive(terms))),
                    rule: `D((...)/${shortTag(R)})`
                });
            }

            // Перетворення послідовного ділення: (A / B) / C => A / (B * C)
            if (op === '/' && L.type === 'Binary' && L.val === '/') {
                results.push({
                    ast: normalizeSigns(replaceFn({
                        type: 'Binary',
                        val: '/',
                        left: cloneNode(L.left),
                        right: { type: 'Binary', val: '*', left: cloneNode(L.right), right: cloneNode(R) }
                    })),
                    rule: `D(/ -> *)`
                });
            }

            traverse(L, (newL) => replaceFn({ type: 'Binary', val: op, left: newL, right: cloneNode(R) }));
            traverse(R, (newR) => replaceFn({ type: 'Binary', val: op, left: cloneNode(L), right: newR }));
        } else if (node.type === 'Unary') {
            traverse(node.expr, (newArg) => replaceFn({ type: 'Unary', val: node.val, expr: newArg }));
        }
    }

    traverse(ast, (root) => root);
    return results;
}

// ==========================================
// 5. СИМУЛЯТОР ВЕКТОРНОЇ СИСТЕМИ (1-в-1 З ЛР №5, ВАРІАНТ 90)
// ==========================================
function simulateVectorSystem(sourceAst, config) {
    const optAst = cloneNode(sourceAst);
    const { latencies, tRead, tWrite, banksCount } = config;
    const hasMemoryPhase = tRead > 0 || tWrite > 0;
    const useBankLimits = hasMemoryPhase && banksCount > 0;

    const units = [
        { id: 'ADD1', name: 'ADD/SUB #1', short: '+ / -', ops: ['+', '-'], state: 'idle', task: null, phaseLeft: 0, heldBank: null, activeTicks: 0 },
        { id: 'ADD2', name: 'ADD/SUB #2', short: '+ / -', ops: ['+', '-'], state: 'idle', task: null, phaseLeft: 0, heldBank: null, activeTicks: 0 },
        { id: 'MUL1', name: 'MUL #1', short: '*', ops: ['*'], state: 'idle', task: null, phaseLeft: 0, heldBank: null, activeTicks: 0 },
        { id: 'DIV1', name: 'DIV #1', short: '/', ops: ['/'], state: 'idle', task: null, phaseLeft: 0, heldBank: null, activeTicks: 0 }
    ];

    const allOps = [];
    const counts = { add: 0, mul: 0, div: 0 };

    function collectOps(node) {
        if (!isOpNode(node)) return;
        getChildren(node).forEach(collectOps);
        node.numId = allOps.length + 1;
        node.opId = `R${node.numId}`;
        node.duration = latencies[node.val];
        node.totalCost = tRead + node.duration + tWrite;
        node.status = 'waiting';
        node.startTime = null;
        node.endTime = null;
        node.readStart = null;
        node.readEnd = null;
        node.execStart = null;
        node.execEnd = null;
        node.writeStart = null;
        node.writeEnd = null;
        node.unitName = null;

        if (node.val === '+' || node.val === '-') counts.add++;
        else if (node.val === '*') counts.mul++;
        else if (node.val === '/') counts.div++;

        allOps.push(node);
    }
    collectOps(optAst);

    const shortRef = (n) => n.opId || (n.type === 'Num' ? (n.raw ?? String(n.val)) : n.val);
    allOps.forEach((op) => {
        op.shortExpr = op.type === 'Unary'
            ? `-${shortRef(op.expr)}`
            : `${shortRef(op.left)} ${op.val} ${shortRef(op.right)}`;
    });

    function assignCriticalPath(node, parentWeight) {
        if (!isOpNode(node)) return;
        node.cpWeight = node.totalCost + parentWeight;
        getChildren(node).forEach((child) => assignCriticalPath(child, node.cpWeight));
    }
    assignCriticalPath(optAst, 0);

    const height = getDepth(optAst);

    if (allOps.length === 0) {
        return {
            root: optAst, units, ops: [], counts, height: 0,
            timeline: [], bankActiveTicks: Array(banksCount).fill(0),
            useBankLimits, hasMemoryPhase, banksCount,
            T1: 0, Tp: 0, Ky: 1, E: 0, n: units.length
        };
    }

    const timeline = [];
    const bankActiveTicks = Array(useBankLimits ? banksCount : 0).fill(0);
    let completed = 0;
    let tick = 0;

    const findFreeBank = (bankSlots) => bankSlots.findIndex((slot) => slot === null);

    while (completed < allOps.length && tick < 5000) {
        tick++;
        const unitCells = Array(units.length).fill(null);
        const bankSlots = useBankLimits ? Array(banksCount).fill(null) : [];

        for (const u of units) {
            if ((u.state === 'reading' || u.state === 'writing') && useBankLimits && u.heldBank !== null) {
                bankSlots[u.heldBank] = { kind: u.state === 'reading' ? 'R' : 'W', op: u.task, unitName: u.name };
            }
        }

        // Пріоритет доступу до банків для блоків, які очікують запису (W)
        for (let uIdx = 0; uIdx < units.length; uIdx++) {
            const u = units[uIdx];
            if (u.state !== 'wait_write') continue;

            if (!useBankLimits) {
                u.state = 'writing';
                u.phaseLeft = tWrite;
                u.task.writeStart = tick;
            } else {
                const bIdx = findFreeBank(bankSlots);
                if (bIdx !== -1) {
                    u.state = 'writing';
                    u.phaseLeft = tWrite;
                    u.heldBank = bIdx;
                    u.task.writeStart = tick;
                    bankSlots[bIdx] = { kind: 'W', op: u.task, unitName: u.name };
                } else {
                    unitCells[uIdx] = { kind: 'WAIT_W', op: u.task };
                }
            }
        }

        const readyOps = allOps.filter((op) => {
            if (op.status !== 'waiting') return false;
            return getChildren(op).every((child) => !isOpNode(child) || child.status === 'done');
        });
        readyOps.sort((a, b) => (b.cpWeight - a.cpWeight) || (a.numId - b.numId));

        for (const op of readyOps) {
            const uIdx = units.findIndex((u, idx) => u.state === 'idle' && u.ops.includes(op.val) && unitCells[idx] === null);
            if (uIdx === -1) continue;
            const u = units[uIdx];

            if (tRead > 0) {
                if (useBankLimits) {
                    const bIdx = findFreeBank(bankSlots);
                    if (bIdx === -1) {
                        unitCells[uIdx] = { kind: 'WAIT_R', op };
                        continue;
                    }
                    u.heldBank = bIdx;
                    bankSlots[bIdx] = { kind: 'R', op, unitName: u.name };
                }
                u.state = 'reading';
                u.task = op;
                u.phaseLeft = tRead;
                op.status = 'active';
                op.startTime = tick;
                op.readStart = tick;
                op.unitName = u.name;
            } else {
                u.state = 'executing';
                u.task = op;
                u.phaseLeft = op.duration;
                op.status = 'active';
                op.startTime = tick;
                op.execStart = tick;
                op.unitName = u.name;
            }
        }

        for (let uIdx = 0; uIdx < units.length; uIdx++) {
            const u = units[uIdx];
            if (u.state === 'reading') {
                unitCells[uIdx] = { kind: 'R', op: u.task };
                u.activeTicks++;
                u.phaseLeft--;
                if (u.phaseLeft === 0) {
                    u.task.readEnd = tick;
                    u.state = 'executing';
                    u.phaseLeft = u.task.duration;
                    u.heldBank = null;
                }
            } else if (u.state === 'executing') {
                if (u.task.execStart === null) u.task.execStart = tick;
                unitCells[uIdx] = { kind: 'E', op: u.task };
                u.activeTicks++;
                u.phaseLeft--;
                if (u.phaseLeft === 0) {
                    u.task.execEnd = tick;
                    if (tWrite > 0) {
                        u.state = 'wait_write';
                    } else {
                        u.task.endTime = tick;
                        u.task.status = 'done';
                        u.task = null;
                        u.state = 'idle';
                        completed++;
                    }
                }
            } else if (u.state === 'writing') {
                unitCells[uIdx] = { kind: 'W', op: u.task };
                u.activeTicks++;
                u.phaseLeft--;
                if (u.phaseLeft === 0) {
                    u.task.writeEnd = tick;
                    u.task.endTime = tick;
                    u.task.status = 'done';
                    u.task = null;
                    u.state = 'idle';
                    u.heldBank = null;
                    completed++;
                }
            }
        }

        if (useBankLimits) {
            bankSlots.forEach((slot, idx) => {
                if (slot !== null) bankActiveTicks[idx]++;
            });
        }

        timeline.push({ tick, unitCells, bankSlots });
    }

    const T1 = allOps.reduce((sum, op) => sum + op.totalCost, 0);
    const Tp = tick;
    const n = units.length;
    const Ky = Tp > 0 ? T1 / Tp : 0;
    const E = Tp > 0 ? Ky / n : 0;

    return {
        root: optAst, units, ops: allOps, counts, height,
        timeline, bankActiveTicks, useBankLimits, hasMemoryPhase, banksCount,
        T1, Tp, Ky, E, n
    };
}

// ==========================================
// 6. ЕВРИСТИКА АДЕКВАТНОСТІ ПКС ТА НАПРАВЛЕНИЙ ПОШУК (ЛР №6)
// ==========================================
function evaluateArchitectureBound(ast, config) {
    const rw = config.tRead + config.tWrite;
    let wAdd = 0, wMul = 0, wDiv = 0, opsCount = 0;

    function walk(node) {
        if (!isOpNode(node)) return 0;
        opsCount++;
        const cost = config.latencies[node.val] + rw;
        if (node.val === '+' || node.val === '-') wAdd += cost;
        else if (node.val === '*') wMul += cost;
        else if (node.val === '/') wDiv += cost;

        const childTimes = getChildren(node).map(walk);
        return Math.max(0, ...childTimes) + cost;
    }

    const crit = walk(ast);
    const addBound = Math.ceil(wAdd / 2); // 2 блоки +/-
    const mulBound = wMul;                // 1 блок *
    const divBound = wDiv;                // 1 блок /
    const memBound = (rw > 0 && config.banksCount > 0)
        ? Math.ceil((opsCount * rw) / config.banksCount)
        : 0;

    const est = Math.max(crit, addBound, mulBound, divBound, memBound);
    return { est, crit, addBound, mulBound, divBound, memBound };
}

function buildFormsAndSearch(simplifiedAst, rawAst, config) {
    const startAst = normalizeSigns(simplifiedAst);
    const env = {};
    const baseVal = evalAstNumeric(rawAst, env);

    const formsByTree = new Map();

    function addCandidate(algebraAst, treeAst, sourceLabel, isDirected = false) {
        const treeKey = astToParenString(treeAst);
        if (formsByTree.has(treeKey)) {
            const ex = formsByTree.get(treeKey);
            if (isDirected) ex.inDirected = true;
            return ex;
        }
        const sim = simulateVectorSystem(treeAst, config);
        const heur = evaluateArchitectureBound(treeAst, config);
        const val = evalAstNumeric(treeAst, env);
        const isEq = Math.abs(val - baseVal) <= 1e-6 * (1 + Math.abs(baseVal));

        const item = {
            treeKey,
            source: sourceLabel,
            cleanStr: astToCleanString(algebraAst),
            parenStr: treeKey,
            sim,
            heur,
            isEq,
            inDirected: isDirected
        };
        formsByTree.set(treeKey, item);
        return item;
    }

    // 1. Базові дерева з ЛР №2, №3 та зважене балансування ЛР №6
    const origItem = addCandidate(startAst, startAst, '0: Початкове AST');
    addCandidate(startAst, optimizeASTByMode(startAst, 'lab2', config), 'ЛР2: Дерево ПФ');
    addCandidate(startAst, optimizeASTByMode(startAst, 'comm', config), 'ЛР3: Комутативне');
    const weightedStart = addCandidate(startAst, optimizeASTByMode(startAst, 'weighted', config), 'ЛР6: Зважене (T)', true);

    // 2. Повний BFS-перебір дистрибутивних форм (як у ЛР №4)
    const visitedStr = new Set([astToCleanString(startAst)]);
    const queue = [{ ast: startAst, step: 0 }];

    while (queue.length > 0 && formsByTree.size < config.maxForms) {
        const curr = queue.shift();
        const nextList = getSingleStepDistributions(curr.ast);

        for (const nb of nextList) {
            const s = astToCleanString(nb.ast);
            if (visitedStr.has(s)) continue;
            visitedStr.add(s);

            const label = `ЛР4 ${curr.step + 1}D: ${nb.rule}`;
            addCandidate(nb.ast, optimizeASTByMode(nb.ast, 'comm', config), label);
            addCandidate(nb.ast, optimizeASTByMode(nb.ast, 'weighted', config), `ЛР6 ${curr.step + 1}D (зваж.): ${nb.rule}`);

            if (formsByTree.size >= config.maxForms) break;
            if (curr.step + 1 < 5) queue.push({ ast: nb.ast, step: curr.step + 1 });
        }
    }

    // Гарантоване додавання повністю розкритої форми (як у ЛР №4)
    let full = cloneNode(startAst);
    let guard = 0;
    while (guard < 40) {
        const nextList = getSingleStepDistributions(full);
        if (nextList.length === 0) break;
        full = nextList[0].ast;
        guard++;
    }
    if (guard > 0) {
        addCandidate(full, optimizeASTByMode(full, 'comm', config), `ЛР4 ${guard}D: Повне розкриття`);
    }

    // 3. Направлений пошук (Best-First + Branch-and-Bound під архітектуру Варіанту 90)
    const dirVisited = new Set([astToCleanString(startAst)]);
    const open = [{ ast: startAst, est: weightedStart.heur.est, depth: 0 }];
    let bestDirTp = weightedStart.sim.Tp;
    let dirSimulated = 1;
    let dirPruned = 0;

    const dirSteps = [{
        step: 1,
        rule: 'Старт (зважене дерево)',
        est: weightedStart.heur.est,
        tp: weightedStart.sim.Tp,
        ops: `${weightedStart.sim.counts.add} / ${weightedStart.sim.counts.mul} / ${weightedStart.sim.counts.div}`,
        status: `Базовий оптимум (Tₚ=${weightedStart.sim.Tp})`
    }];

    const maxDirSims = Math.min(12, Math.max(5, Math.floor(config.maxForms / 3)));

    while (open.length > 0 && dirSimulated < maxDirSims) {
        open.sort((a, b) => (a.est - b.est) || (a.depth - b.depth));
        const curr = open.shift();
        const neighbors = getSingleStepDistributions(curr.ast);

        for (const nb of neighbors) {
            const s = astToCleanString(nb.ast);
            if (dirVisited.has(s)) continue;
            dirVisited.add(s);

            const balTree = optimizeASTByMode(nb.ast, 'weighted', config);
            const h = evaluateArchitectureBound(balTree, config);

            // Відсікання гілок, чия нижня межа часу вже гірша за поточний знайдений оптимум
            if (h.est > bestDirTp) {
                dirPruned++;
                dirSteps.push({
                    step: dirSteps.length + 1,
                    rule: nb.rule,
                    est: h.est,
                    tp: '—',
                    ops: 'відсічено',
                    status: `Відсічено (T_est=${h.est} > ${bestDirTp})`
                });
                continue;
            }

            const cand = addCandidate(nb.ast, balTree, `Напр. пошук: ${nb.rule}`, true);
            dirSimulated++;

            let status = 'Перевірено, додано в чергу';
            if (cand.sim.Tp < bestDirTp) {
                bestDirTp = cand.sim.Tp;
                status = `Новий оптимум (Tₚ=${cand.sim.Tp})`;
            }

            dirSteps.push({
                step: dirSteps.length + 1,
                rule: nb.rule,
                est: h.est,
                tp: cand.sim.Tp,
                ops: `${cand.sim.counts.add} / ${cand.sim.counts.mul} / ${cand.sim.counts.div}`,
                status
            });

            if (curr.depth + 1 < 4) open.push({ ast: nb.ast, est: h.est, depth: curr.depth + 1 });
            if (dirSimulated >= maxDirSims) break;
        }
    }

    // Сортування: мінімальне Tp -> вища ефективність E -> менша кількість операцій
    const forms = Array.from(formsByTree.values()).sort((a, b) => {
        if (a.sim.Tp !== b.sim.Tp) return a.sim.Tp - b.sim.Tp;
        if (Math.abs(b.sim.E - a.sim.E) > 1e-6) return b.sim.E - a.sim.E;
        return a.sim.ops.length - b.sim.ops.length;
    });

    return {
        origItem,
        bestItem: forms[0],
        forms,
        directed: {
            bestTp: bestDirTp,
            simulated: dirSimulated,
            pruned: dirPruned,
            totalBfs: forms.length,
            steps: dirSteps
        }
    };
}

// ==========================================
// 7. ВІЗУАЛІЗАЦІЯ (ЕВКАЛІПТУС + SVG + ЖУРНАЛ + ТАБЛИЦЯ ФОРМ + НАПРАВЛЕНИЙ ПОШУК)
// ==========================================
let currentState = null;

function renderVerticalDiagram(sim) {
    const container = document.getElementById('ganttOutput');
    if (sim.Tp === 0) {
        container.innerHTML = '<p>Операцій немає — діаграма порожня.</p>';
        return;
    }

    let unitsHtml = `
    <div class="eu-block">
      <div class="eu-title">Векторна система (Операційні блоки)</div>
      <table class="eu-table">
        <thead>
          <tr>
            <th class="col-t">T</th>
            ${sim.units.map((u) => `<th>${u.name}<small>${u.short}</small></th>`).join('')}
          </tr>
        </thead>
        <tbody>
    `;

    for (const row of sim.timeline) {
        unitsHtml += `<tr><td class="col-t">${row.tick}</td>`;
        for (const cell of row.unitCells) {
            if (!cell) {
                unitsHtml += `<td class="eu-cell-idle"></td>`;
            } else if (cell.kind === 'R') {
                unitsHtml += `<td class="eu-cell-read" title="Читання операндів для ${cell.op.opId}: ${cell.op.shortExpr}">R [${cell.op.opId}]</td>`;
            } else if (cell.kind === 'E') {
                unitsHtml += `<td class="eu-cell-exec" title="Виконання ${cell.op.opId}: ${cell.op.shortExpr}">[${cell.op.opId}]<span class="eu-sub">${cell.op.shortExpr}</span></td>`;
            } else if (cell.kind === 'W') {
                unitsHtml += `<td class="eu-cell-write" title="Запис результату ${cell.op.opId}">W [${cell.op.opId}]</td>`;
            } else if (cell.kind === 'WAIT_R') {
                unitsHtml += `<td class="eu-cell-wait">очік. R</td>`;
            } else if (cell.kind === 'WAIT_W') {
                unitsHtml += `<td class="eu-cell-wait">очік. W</td>`;
            }
        }
        unitsHtml += `</tr>`;
    }

    unitsHtml += `
        </tbody>
        <tfoot>
          <tr>
            <td class="col-t">Cef</td>
            ${sim.units.map((u) => `<td>${(u.activeTicks / sim.Tp).toFixed(2)}</td>`).join('')}
          </tr>
        </tfoot>
      </table>
    </div>
    `;

    let banksHtml = '';
    if (sim.useBankLimits) {
        banksHtml = `
      <div class="eu-block">
        <div class="eu-title">Спільна пам’ять (Банки B1–B${sim.banksCount})</div>
        <table class="eu-table">
          <thead>
            <tr>
              <th class="col-t">T</th>
              ${Array.from({ length: sim.banksCount }, (_, i) => `<th>B${i + 1}<small>банк</small></th>`).join('')}
            </tr>
          </thead>
          <tbody>
        `;

        for (const row of sim.timeline) {
            banksHtml += `<tr><td class="col-t">${row.tick}</td>`;
            for (const slot of row.bankSlots) {
                if (!slot) banksHtml += `<td class="eu-cell-idle"></td>`;
                else if (slot.kind === 'R') banksHtml += `<td class="eu-cell-read">R [${slot.op.opId}]</td>`;
                else banksHtml += `<td class="eu-cell-write">W [${slot.op.opId}]</td>`;
            }
            banksHtml += `</tr>`;
        }

        banksHtml += `
          </tbody>
          <tfoot>
            <tr>
              <td class="col-t">Cef</td>
              ${sim.bankActiveTicks.map((cnt) => `<td>${(cnt / sim.Tp).toFixed(2)}</td>`).join('')}
            </tr>
          </tfoot>
        </table>
      </div>
        `;
    } else if (sim.hasMemoryPhase) {
        banksHtml = `<div class="eu-block"><div class="eu-note"><strong>Пам’ять без обмеження банків (B = ∞):</strong><br>Кожен блок виконує <code>R</code> і <code>W</code> без конфліктів доступу.</div></div>`;
    } else {
        banksHtml = `<div class="eu-block"><div class="eu-note"><strong>Спрощений режим (R = 0, W = 0):</strong><br>Моделюється лише чистий час роботи функціональних блоків.</div></div>`;
    }

    container.innerHTML = unitsHtml + banksHtml;
}

function renderSVGTree(root) {
    const svg = document.getElementById('treeSvg');
    svg.innerHTML = '';

    const radius = 21;
    const vSpace = 84;
    const hSpace = 80;

    function buildLayout(node, depth = 1) {
        if (!node) return null;
        const children = getChildren(node).map((c) => buildLayout(c, depth + 1));
        return { node, x: 0, y: depth * vSpace, children };
    }

    const layout = buildLayout(root);
    if (!layout) return;

    let currentX = 55;
    function assignX(info) {
        if (info.children.length === 0) {
            info.x = currentX;
            currentX += hSpace;
        } else {
            info.children.forEach(assignX);
            info.x = (info.children[0].x + info.children[info.children.length - 1].x) / 2;
        }
    }
    assignX(layout);

    const width = Math.max(360, currentX + 65);
    const height = (getDepth(root) + 1) * vSpace + 40;
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    function drawEdge(x1, y1, x2, y2) {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', x1); line.setAttribute('y1', y1);
        line.setAttribute('x2', x2); line.setAttribute('y2', y2);
        line.setAttribute('class', 'tree-line');
        svg.appendChild(line);
    }

    function drawNode(info) {
        info.children.forEach((c) => {
            drawEdge(info.x, info.y, c.x, c.y);
            drawNode(c);
        });

        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        const op = isOpNode(info.node);
        g.setAttribute('class', `tree-node ${op ? 'op' : 'leaf'}`);

        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', info.x);
        circle.setAttribute('cy', info.y);
        circle.setAttribute('r', radius);

        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', info.x);
        text.setAttribute('y', info.y);
        text.setAttribute('class', 'main-txt');
        text.textContent = info.node.type === 'Num' ? (info.node.raw ?? info.node.val) : info.node.val;

        g.appendChild(circle);
        g.appendChild(text);

        if (op && info.node.opId) {
            const metaId = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            metaId.setAttribute('x', info.x + radius + 6);
            metaId.setAttribute('y', info.y + 4);
            metaId.setAttribute('class', 'meta-id');
            metaId.textContent = info.node.opId;
            g.appendChild(metaId);
        }

        svg.appendChild(g);
    }

    drawNode(layout);
}

function formatRange(start, end) {
    if (start === null || end === null) return '—';
    return start === end ? `${start}` : `${start}..${end}`;
}

function renderLogTable(ops) {
    const tbody = document.getElementById('logTableBody');
    if (ops.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7">Операцій немає</td></tr>';
        return;
    }

    const sorted = [...ops].sort((a, b) => (a.startTime - b.startTime) || (a.numId - b.numId));
    tbody.innerHTML = sorted.map((op) => `
    <tr>
      <td><strong>${op.opId}</strong></td>
      <td><span class="pill">${op.val}</span></td>
      <td><code>${op.shortExpr}</code></td>
      <td>${op.unitName}</td>
      <td>${formatRange(op.readStart, op.readEnd)}</td>
      <td>${formatRange(op.writeStart, op.writeEnd)}</td>
      <td><strong>${op.totalCost}</strong></td>
    </tr>
    `).join('');
}

function renderDirectedTab(state) {
    const d = state.directed;
    const opt = state.bestItem;
    const h = opt.heur;
    const savedPct = d.totalBfs > 0 ? Math.max(0, Math.round(((d.totalBfs - d.simulated) / d.totalBfs) * 100)) : 0;

    let bottleneck = 'Довжина критичного шляху дерева';
    if (h.divBound >= h.crit && h.divBound >= h.mulBound && h.divBound > 0) bottleneck = 'Єдиний блок ділення (DIV #1)';
    else if (h.mulBound >= h.crit && h.mulBound > 0) bottleneck = 'Єдиний блок множення (MUL #1)';
    else if (h.memBound >= h.crit && h.memBound > 0) bottleneck = 'Конфлікти на банках спільної пам’яті';
    else if (h.addBound >= h.crit && h.addBound > 0) bottleneck = 'Завантаження блоків додавання-віднімання (ADD/SUB)';

    document.getElementById('directedOutput').innerHTML = `
      <div class="dir-summary">
        <div class="dir-card"><span>Форм у повному BFS</span><strong>${d.totalBfs}</strong></div>
        <div class="dir-card"><span>Симуляцій (напр. пошук)</span><strong>${d.simulated}</strong></div>
        <div class="dir-card"><span>Відсічено за евристикою</span><strong>${d.pruned}</strong></div>
        <div class="dir-card"><span>Скорочення перебору</span><strong>${savedPct}%</strong></div>
      </div>
      <div class="dir-analysis">
        <strong>Оцінка адекватності архітектурі (Варіант 90: 2 +/-, 1 *, 1 /):</strong><br>
        Нижня межа обчислюється як <code>T_est = max(T_crit, ⌈W(±)/2⌉, W(*), W(/), L_mem)</code>.
        Для оптимальної форми: <code>T_crit=${h.crit}</code>, <code>ADD/SUB=${h.addBound}</code>,
        <code>MUL=${h.mulBound}</code>, <code>DIV=${h.divBound}</code>, <code>MEM=${h.memBound}</code> →
        фактичний час <strong>Tₚ = ${opt.sim.Tp} такт.</strong> (направлений пошук знайшов <strong>Tₚ = ${d.bestTp}</strong>).<br>
        Головний обмежувальний фактор системи на цьому виразі: <strong>${bottleneck}</strong>.
      </div>
      <div class="scroll-box">
        <table class="log-table">
          <thead>
            <tr>
              <th>Крок</th>
              <th>Перетворення</th>
              <th>Оцінка T_est</th>
              <th>Факт. Tₚ</th>
              <th>Оп. (± / * / /)</th>
              <th>Рішення алгоритму</th>
            </tr>
          </thead>
          <tbody>
            ${d.steps.map(s => `
              <tr>
                <td>${s.step}</td>
                <td><code>${s.rule}</code></td>
                <td>${s.est}</td>
                <td><strong>${s.tp}</strong></td>
                <td>${s.ops}</td>
                <td>${s.status}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
}

function selectForm(idx) {
    if (!currentState) return;
    const item = currentState.forms[idx];
    const sim = item.sim;

    document.querySelectorAll('#formsTableBody tr').forEach((tr, i) => {
        tr.classList.toggle('active-row', i === idx);
    });

    document.getElementById('statT1').textContent = `${sim.T1}`;
    document.getElementById('statTp').textContent = `${sim.Tp}`;
    document.getElementById('statKy').textContent = sim.Ky.toFixed(2);
    document.getElementById('statEff').textContent = `${sim.E.toFixed(2)} (${(sim.E * 100).toFixed(0)}%)`;

    document.getElementById('selectedTitle').textContent =
        `Форма №${idx + 1} (${item.source})${idx === 0 ? ' — ОПТИМАЛЬНА' : ''}:`;
    document.getElementById('cleanFormula').textContent = item.cleanStr;
    document.getElementById('optFormula').textContent = item.parenStr;
    document.getElementById('equivVal').textContent = item.isEq ? '✔ еквівалентно початковому АВ' : '✖ розбіжність';
    document.getElementById('equivLine').classList.remove('hidden');
    document.getElementById('formulaBox').classList.remove('hidden');

    renderVerticalDiagram(sim);
    renderSVGTree(sim.root);
    renderLogTable(sim.ops);
}

function runLab6() {
    const input = document.getElementById('exprInput').value.trim();
    const errBox = document.getElementById('errorBox');
    const sucBox = document.getElementById('successBox');
    const formulaBox = document.getElementById('formulaBox');
    const formsSection = document.getElementById('formsSection');

    errBox.classList.add('hidden');
    sucBox.classList.add('hidden');
    formulaBox.classList.add('hidden');
    formsSection.classList.add('hidden');

    if (!input) {
        errBox.innerHTML = '<strong>Помилка:</strong> Введіть арифметичний вираз.';
        errBox.classList.remove('hidden');
        return;
    }

    const parseNonNeg = (id, fallback) => {
        const val = parseInt(document.getElementById(id).value, 10);
        return Number.isNaN(val) ? fallback : Math.max(0, val);
    };

    const config = {
        latencies: {
            '+': Math.max(1, parseNonNeg('tAdd', 1)),
            '-': Math.max(1, parseNonNeg('tSub', 1)),
            '*': Math.max(1, parseNonNeg('tMul', 2)),
            '/': Math.max(1, parseNonNeg('tDiv', 4))
        },
        tRead: parseNonNeg('tRead', 1),
        tWrite: parseNonNeg('tWrite', 1),
        banksCount: parseNonNeg('banksCount', 3),
        maxForms: Math.max(5, Math.min(80, parseNonNeg('maxForms', 40)))
    };

    try {
        const rawAst = parseExpression(input);
        const deepAst = fullSimplify(rawAst, true);
        const divErrors = findDivisionByZero(deepAst);

        if (divErrors.length > 0) {
            errBox.innerHTML = `<strong>Виявлено ділення на нуль (${divErrors.length}):</strong>` +
                divErrors.map((e, i) => `
          <div class="div-err-item">
            <strong>${i + 1}.</strong> Чисельник: <code>${e.numerator}</code> |
            Знаменник: <code>${e.originalDenominator}</code>
            ${e.originalDenominator !== e.simplifiedDenominator ? ` → <code>${e.simplifiedDenominator}</code>` : ' (дорівнює 0)'}
          </div>
        `).join('');
            errBox.classList.remove('hidden');
            resetOutputs();
            return;
        }

        const simplifiedAst = fullSimplify(rawAst, false);
        const state = buildFormsAndSearch(simplifiedAst, rawAst, config);
        currentState = state;

        const minTp = state.bestItem.sim.Tp;
        const tbody = document.getElementById('formsTableBody');
        tbody.innerHTML = '';

        state.forms.forEach((f, i) => {
            const tr = document.createElement('tr');
            if (f.sim.Tp === minTp) tr.classList.add('opt-row');
            tr.onclick = () => selectForm(i);

            let marks = '';
            if (i === 0) marks += `<span class="tag tag-opt">Оптимальна</span>`;
            else if (f.sim.Tp === minTp) marks += `<span class="tag tag-opt">Мін. Tₚ</span>`;
            else marks += `<span class="tag ${f.isEq ? 'tag-ok' : 'tag-err'}">${f.isEq ? 'OK' : 'ERR'}</span>`;
            if (f.inDirected) marks += `<span class="tag tag-dir">Напр.</span>`;

            tr.innerHTML = `
              <td>${i + 1}</td>
              <td class="col-src"><span class="tag tag-step">${f.source}</span></td>
              <td class="col-expr" title="${f.cleanStr}">${f.cleanStr}</td>
              <td>${f.sim.counts.add} / ${f.sim.counts.mul} / ${f.sim.counts.div}</td>
              <td>${f.sim.height}</td>
              <td>${f.sim.T1}</td>
              <td><strong>${f.sim.Tp}</strong></td>
              <td>${f.sim.Ky.toFixed(2)}</td>
              <td>${(f.sim.E * 100).toFixed(0)}%</td>
              <td>${marks}</td>
            `;
            tbody.appendChild(tr);
        });

        formsSection.classList.remove('hidden');
        renderDirectedTab(state);
        selectForm(0);

        const gain = state.origItem.sim.Tp - minTp;
        const gainText = gain > 0 ? `, виграш щодо початкового AST: -${gain} такт.` : '';
        const memText = (config.tRead > 0 || config.tWrite > 0)
            ? `R=${config.tRead}, W=${config.tWrite}, B=${config.banksCount || '∞'}`
            : 'без R/W';
        sucBox.textContent = `Успіх! Промодельовано ${state.forms.length} еквівалентних форм (${memText}). Оптимальний час: Tₚ = ${minTp} такт.${gainText}`;
        sucBox.classList.remove('hidden');
    } catch (e) {
        errBox.innerHTML = `<strong>Помилка:</strong> ${e.message}`;
        errBox.classList.remove('hidden');
        resetOutputs();
    }
}

function resetOutputs() {
    currentState = null;
    document.getElementById('statT1').textContent = '-';
    document.getElementById('statTp').textContent = '-';
    document.getElementById('statKy').textContent = '-';
    document.getElementById('statEff').textContent = '-';
    document.getElementById('formsTableBody').innerHTML = '';
    document.getElementById('ganttOutput').innerHTML = '';
    document.getElementById('treeSvg').innerHTML = '';
    document.getElementById('logTableBody').innerHTML = '';
    document.getElementById('directedOutput').innerHTML = '';
}

function loadTest(expr) {
    document.getElementById('exprInput').value = expr;
    runLab6();
}

function clearAll() {
    document.getElementById('exprInput').value = '';
    document.getElementById('errorBox').classList.add('hidden');
    document.getElementById('successBox').classList.add('hidden');
    document.getElementById('formulaBox').classList.add('hidden');
    document.getElementById('formsSection').classList.add('hidden');
    resetOutputs();
}

function switchTab(tabId, btn) {
    document.querySelectorAll('.tab-content').forEach((el) => el.classList.add('hidden'));
    document.querySelectorAll('.tab-btn').forEach((el) => el.classList.remove('active'));
    document.getElementById(tabId).classList.remove('hidden');
    if (btn) btn.classList.add('active');
}

window.addEventListener('DOMContentLoaded', runLab6);