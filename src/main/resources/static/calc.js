'use strict';
// 投注计算器：算法（纯函数）、默认值和四语文案。浏览器和服务端渲染共用。
// 赔率一律用小数。每一关的结果：w 赢，v 作废（按 1.00 算），l 输（按 0 算）
const factor = ([d, r]) => r === 'l' ? 0 : r === 'v' ? 1 : d;
const comboOdds = legs => legs.reduce((p, x) => p * factor(x), 1);
// 从 n 关里取 k 关的所有组合赔率之和，k 从 min 到 max。lines 是注数
function systemBet(legs, min, max) {
  const sum = [1], cnt = [1];
  for (const x of legs) for (let k = sum.length; k > 0; k--) { sum[k] = (sum[k] || 0) + sum[k - 1] * factor(x); cnt[k] = (cnt[k] || 0) + cnt[k - 1]; }
  let ret = 0, lines = 0; for (let k = min; k <= max; k++) { ret += sum[k]; lines += cnt[k]; }
  return { ret, lines };
}
// 每边投注额 s，名次部分按 f 折算。返回跑赢、只进名次两种情况的派彩
function eachWay(d, s, f) { const place = 1 + (d - 1) * f; return { place, stake: 2 * s, won: s * d + s * place, placed: s * place }; }
// 把总额按赔率分给多个结果，任何一个命中派彩都相同
function dutching(odds, total) { const book = odds.reduce((p, d) => p + 1 / d, 0); return { book, stakes: odds.map(d => total / d / book), ret: total / book }; }

// 系统投注：[名称, 关数, 最少几关, 最多几关]
const SYSTEMS = {
  trixie: ['Trixie', 3, 2, 3], patent: ['Patent', 3, 1, 3], yankee: ['Yankee', 4, 2, 4], lucky15: ['Lucky 15', 4, 1, 4], canadian: ['Canadian (Super Yankee)', 5, 2, 5], lucky31: ['Lucky 31', 5, 1, 5], heinz: ['Heinz', 6, 2, 6], lucky63: ['Lucky 63', 6, 1, 6],
  s23: ['2/3', 3, 2, 2], s24: ['2/4', 4, 2, 2], s34: ['3/4', 4, 3, 3], s25: ['2/5', 5, 2, 2], s35: ['3/5', 5, 3, 3], s45: ['4/5', 5, 4, 4]
};
const FRACTIONS = { '1/2': 1 / 2, '1/3': 1 / 3, '1/4': 1 / 4, '1/5': 1 / 5, '1/6': 1 / 6 };
const MAX_LEGS = { acca: 12, dutch: 10 };
const tool = {
  acca: { s: '10', legs: [['2.00', 'w'], ['1.80', 'w'], ['1.50', 'w']] },
  lucky15: { s: '1', y: 'lucky15', legs: [['3.00', 'w'], ['4.00', 'w'], ['2.50', 'w'], ['5.00', 'l'], ['2.00', 'w'], ['2.00', 'w']] },
  eachway: { s: '5', f: '1/5', o: '9.00' },
  dutch: { s: '100', legs: [['3.00'], ['4.50'], ['6.00']] }
};

const CALC_SLUG = { acca: ['accumulator', 'accumulator', 'combinada', 'combine'], lucky15: ['lucky-15', 'lucky-15', 'sistema', 'systeme'], eachway: ['each-way', 'each-way', 'each-way', 'each-way'], dutch: ['dutching', 'dutching', 'dutching', 'dutching'] };
// h 页面标题，t 搜索标题，p 简介，how 说明段落，q 常见问题
const CALC = {
  acca: {
    h: ['串关计算器', 'Accumulator calculator', 'Calculadora de combinadas y parlays', 'Calculateur de paris combiné'],
    t: ['串关计算器：总赔率、派彩和作废关', 'Accumulator Calculator: Acca Odds and Returns', 'Calculadora de combinadas y parlays: cuota y premio', 'Calculateur de paris combiné : cote et gain'],
    p: ['填入每一关的赔率和投注额，算出总赔率、总派彩和净赢。某一关作废也能算。', 'Enter the odds of each leg and your stake to get the combined odds, total return and profit. Void legs are handled too.', 'Introduce la cuota de cada selección y tu apuesta para ver la cuota total, el cobro y la ganancia. También con selecciones anuladas.', 'Saisissez la cote de chaque sélection et votre mise pour obtenir la cote totale, le retour et le gain. Les sélections annulées sont prises en compte.'],
    how: [
      ['串关的总赔率等于各关赔率相乘。例如 2.00 × 1.80 × 1.50 = 5.40，投 10 全中可拿回 54，净赢 44。只要有一关输，整注就输。', '庄家在每一关都有抽水，串得越多抽水叠得越高。三关各抽 5%，合起来约 16%。'],
      ['The combined odds are the odds of every leg multiplied together. For example, 2.00 × 1.80 × 1.50 = 5.40, so a stake of 10 returns 54, a profit of 44. If one leg loses, the whole bet loses.', 'The bookmaker takes a margin on every leg, and those margins multiply. Three legs with a 5% margin each add up to about 16%.'],
      ['La cuota total es el producto de las cuotas de todas las selecciones. Por ejemplo, 2.00 × 1.80 × 1.50 = 5.40: con 10 apostados cobras 54 y ganas 44. Si falla una selección, pierdes toda la apuesta.', 'La casa tiene un margen en cada selección y esos márgenes se multiplican. Tres selecciones con un 5 % cada una suman cerca del 16 %.'],
      ['La cote totale est le produit des cotes de toutes les sélections. Par exemple, 2,00 × 1,80 × 1,50 = 5,40 : une mise de 10 rapporte 54, soit un gain net de 44. Si une sélection perd, tout le pari est perdu.', 'Le bookmaker prend une marge sur chaque sélection et ces marges se multiplient. Trois sélections à 5 % de marge reviennent à environ 16 %.']
    ],
    q: [
      [['串关是什么意思？', '把几场比赛放进同一注，2 场叫两串一，3 场叫三串一。全部命中才有派彩。'], ['串关里有一关作废怎么办？', '通常把这一关按赔率 1.00 计算，其余各关继续有效。具体以平台规则为准。'], ['为什么串关很难赢？', '每一关都要命中，机会是相乘的。三关各有 50% 机会，全中只有 12.5%。'], ['提前兑现会算在里面吗？', '不会。提前兑现的金额由平台决定，这里只算比赛全部结束后的派彩。']],
      [['What is an accumulator bet?', 'One bet made up of several selections, often called an acca. Two selections are a double, three a treble. All of them must win for the bet to pay.'], ['What happens if one leg of an accumulator is void?', 'The leg is normally treated as odds of 1.00 and the other legs stand. Check the rules of your bookmaker.'], ['Why are accumulators so hard to win?', 'Every leg has to win, so the chances multiply. Three legs with a 50% chance each all win only 12.5% of the time.'], ['Does the result include cash out?', 'No. The bookmaker sets the cash out price. This calculator shows what is paid once every event has finished.']],
      [['¿Qué es una apuesta combinada?', 'Una sola apuesta con varias selecciones. Con dos es una doble y con tres una triple. Hay que acertarlas todas para cobrar.'], ['¿Qué pasa si se anula una selección de la combinada?', 'Lo normal es contarla con cuota 1.00 y mantener las demás. Revisa las reglas de tu casa de apuestas.'], ['¿Por qué es tan difícil ganar una combinada?', 'Hay que acertar todo, así que las probabilidades se multiplican. Tres selecciones al 50 % solo se aciertan juntas el 12.5 % de las veces.'], ['¿Combinada y parlay son lo mismo?', 'Sí. En México y Estados Unidos se dice parlay y en otros países combinada o acumulada. El cálculo es igual.']],
      [['C’est quoi un pari combiné ?', 'Un seul pari qui réunit plusieurs sélections. Il faut que toutes soient gagnantes pour être payé.'], ['Que se passe-t-il si une sélection du combiné est annulée ?', 'En général, elle compte pour une cote de 1,00 et les autres restent valables. Vérifiez les règles de votre bookmaker.'], ['Pourquoi un combiné est-il si difficile à gagner ?', 'Il faut tout trouver, donc les chances se multiplient. Trois sélections à 50 % ne passent ensemble que 12,5 % du temps.'], ['Le cash out est-il compté ?', 'Non. Son montant est fixé par le bookmaker. Ce calcul donne le retour une fois tous les matchs terminés.']]
    ]
  },
  lucky15: {
    h: ['Lucky 15 与系统投注计算器', 'Lucky 15, Trixie and Yankee calculator', 'Calculadora de apuestas de sistema', 'Calculateur de paris système'],
    t: ['Lucky 15、Trixie、Yankee 系统投注计算器', 'Lucky 15 Calculator, with Trixie, Yankee and Heinz', 'Calculadora de apuestas de sistema: 2/3, 3/4 y Lucky 15', 'Calculateur de paris système : 2/3, 3/4 et Lucky 15'],
    p: ['算 Lucky 15、Trixie、Patent、Yankee、Heinz 和 2/3、3/4 等系统投注的注数、总投注额和派彩。', 'Work out the number of bets, total stake and returns for a Lucky 15, Trixie, Patent, Yankee, Heinz and systems such as 2/3 or 3/4.', 'Calcula el número de apuestas, el importe total y el cobro de sistemas como 2/3, 3/4, Trixie, Yankee o Lucky 15.', 'Calculez le nombre de paris, la mise totale et le retour d’un système 2/3, 3/4, Trixie, Yankee ou Lucky 15.'],
    how: [
      ['系统投注把几场比赛拆成多注小串关，所以错一两场也可能有派彩。投注额按每一注计算，总投注额要乘以注数。', 'Lucky 15 选 4 场，共 15 注：4 个单场、6 个两串、4 个三串和 1 个四串。每注 1，赔率 3.00、4.00、2.50 命中，另一场输，共投 15，拿回 69。'],
      ['A system bet splits your selections into many smaller bets, so you can still get a return when one or two lose. The stake is per bet, so multiply it by the number of bets.', 'A Lucky 15 covers 4 selections with 15 bets: 4 singles, 6 doubles, 4 trebles and 1 fourfold. At 1 per bet, with winners at 3.00, 4.00 and 2.50 and one loser, you stake 15 and get back 69.'],
      ['Un sistema reparte tus selecciones en muchas combinadas pequeñas, así que puedes cobrar algo aunque falles una o dos. El importe es por apuesta: multiplícalo por el número de apuestas.', 'Un Lucky 15 cubre 4 selecciones con 15 apuestas: 4 simples, 6 dobles, 4 triples y 1 cuádruple. Con 1 por apuesta, aciertos a 3.00, 4.00 y 2.50 y un fallo, apuestas 15 y cobras 69.'],
      ['Un système répartit vos sélections en plusieurs petits combinés : vous pouvez toucher un retour même avec une ou deux erreurs. La mise est par pari, il faut la multiplier par le nombre de paris.', 'Un Lucky 15 couvre 4 sélections avec 15 paris : 4 simples, 6 doubles, 4 triples et 1 quadruple. À 1 par pari, avec 3,00, 4,00 et 2,50 gagnants et une erreur, vous misez 15 et récupérez 69.']
    ],
    q: [
      [['Lucky 15 和 Yankee 有什么区别？', '两者都选 4 场。Yankee 没有单场，共 11 注，至少中 2 场才有派彩。Lucky 15 多 4 个单场，中 1 场就有派彩。'], ['2/3 系统是什么意思？', '选 3 场，拆成所有两串组合，共 3 注。至少中 2 场才有派彩。'], ['会算平台的 Lucky 15 加奖吗？', '不会。有些平台在只中一场或全中时加奖，规则各不相同，请看平台条款。']],
      [['What is the difference between a Lucky 15 and a Yankee?', 'Both use 4 selections. A Yankee has 11 bets and no singles, so you need at least 2 winners. A Lucky 15 adds 4 singles, so 1 winner gives a return.'], ['How many bets are in each system?', 'Trixie 4, Patent 7, Yankee 11, Lucky 15 15, Canadian 26, Lucky 31 31, Heinz 57 and Lucky 63 63.'], ['Are Lucky 15 bonuses included?', 'No. Some bookmakers pay extra for one winner or for all winners, and the rules differ. Read the terms of your bookmaker.']],
      [['¿Qué significa un sistema 2/3?', 'Eliges 3 selecciones y se forman todas las dobles posibles: 3 apuestas. Necesitas al menos 2 aciertos para cobrar.'], ['¿En qué se diferencian Lucky 15 y Yankee?', 'Ambos usan 4 selecciones. El Yankee tiene 11 apuestas sin simples y exige 2 aciertos. El Lucky 15 suma 4 simples, así que cobras con 1 acierto.'], ['¿Se incluyen los bonos de la casa?', 'No. Algunas casas pagan un extra según los aciertos y cada una tiene sus reglas. Consulta sus términos.']],
      [['Que veut dire un système 2/3 ?', 'Vous choisissez 3 sélections et tous les doubles possibles sont joués, soit 3 paris. Il faut au moins 2 bonnes réponses pour toucher un retour.'], ['Quelle différence entre un Lucky 15 et un Yankee ?', 'Les deux portent sur 4 sélections. Le Yankee compte 11 paris sans simple et demande 2 gagnants. Le Lucky 15 ajoute 4 simples : 1 gagnant suffit pour un retour.'], ['Les bonus du bookmaker sont-ils comptés ?', 'Non. Certains bookmakers majorent les gains selon le nombre de bonnes réponses, avec leurs propres règles. Lisez leurs conditions.']]
    ]
  },
  eachway: {
    h: ['Each way 计算器', 'Each way calculator', 'Calculadora each way: ganador y colocado', 'Calculateur each way : gagnant et placé'],
    t: ['Each way 计算器：赛马独赢加名次派彩', 'Each Way Calculator: Win and Place Returns', 'Calculadora each way: ganador y colocado', 'Calculateur each way : gagnant et placé'],
    p: ['算赛马、高尔夫等 each way 投注在跑赢、只进名次和没进名次时各拿回多少。', 'See what an each way bet returns if your pick wins, only places, or finishes out of the places. Works for racing, golf and more.', 'Calcula cuánto cobras en una apuesta each way si tu selección gana, solo queda colocada o no se coloca. Sirve para hípica, golf y más.', 'Calculez le retour d’un pari each way si votre sélection gagne, se place seulement ou ne se place pas. Pour l’hippisme, le golf et d’autres sports.'],
    how: [
      ['Each way 是两注相同金额的投注：一注押跑赢，一注押进名次。所以每边投 5，总共要付 10。', '名次部分按折算赔率派彩。赔率 9.00、名次折算 1/5 时，名次赔率是 1 + 8 × 1/5 = 2.60。跑赢拿回 45 + 13 = 58，只进名次拿回 13。'],
      ['An each way bet is two bets of the same size: one to win and one to place. A stake of 5 each way therefore costs 10.', 'The place part pays a fraction of the odds. At 9.00 with 1/5 place terms, the place odds are 1 + 8 × 1/5 = 2.60. A winner returns 45 + 13 = 58, and a placed runner returns 13.'],
      ['Una apuesta each way son dos apuestas iguales: una a ganador y otra a colocado. Por eso 5 each way cuesta 10.', 'La parte de colocado paga una fracción de la cuota. Con cuota 9.00 y 1/5, la cuota de colocado es 1 + 8 × 1/5 = 2.60. Si gana cobras 45 + 13 = 58, y si solo se coloca, 13.'],
      ['Un pari each way, ce sont deux paris de même montant : un gagnant et un placé. Une mise de 5 each way coûte donc 10.', 'La partie placé paie une fraction de la cote. À 9,00 avec 1/5, la cote placé est de 1 + 8 × 1/5 = 2,60. Une victoire rapporte 45 + 13 = 58, une simple place 13.']
    ],
    q: [
      [['前几名算进名次？', '看参赛数量、比赛类型和平台规则。英国赛马常见的是 5 到 7 匹取前 2 名、1/4 赔率，8 匹以上取前 3 名、1/5 赔率。以投注单上写的为准。'], ['为什么只进名次还可能亏？', '跑赢那一注输掉了。名次赔率低于 2.00 时，拿回的钱不够抵两注的本金。'], ['会算退赛扣减和并列名次吗？', '不会。退赛扣减（Rule 4）和并列名次会减少实际派彩。']],
      [['What is each way betting?', 'A bet in two equal halves: one on your pick to win, one on it to finish in the places. You can get something back without winning.'], ['How many places are paid?', 'It depends on the number of runners, the type of race and the bookmaker. Common UK racing terms are 2 places at 1/4 odds for 5 to 7 runners, and 3 places at 1/5 for 8 or more. The terms on your bet slip apply.'], ['Can I lose money if my horse places?', 'Yes. The win half of the bet loses, so if the place odds are below 2.00 the return does not cover both stakes.'], ['Are Rule 4 deductions and dead heats included?', 'No. Both can reduce the amount you are actually paid.']],
      [['¿Cuántos puestos se pagan?', 'Depende del número de participantes, del tipo de carrera y de la casa. En la hípica británica es habitual pagar 2 puestos a 1/4 con 5 a 7 caballos y 3 puestos a 1/5 con 8 o más. Vale lo que indique tu boleto.'], ['¿Puedo perder dinero si queda colocado?', 'Sí. Pierdes la mitad apostada a ganador. Si la cuota de colocado es menor de 2.00, el cobro no cubre las dos apuestas.'], ['¿Incluye deducciones por retirada y empates?', 'No. Ambos pueden reducir lo que cobras en realidad.']],
      [['Combien de places sont payées ?', 'Cela dépend du nombre de partants, du type de course et du bookmaker. Dans les courses britanniques, on trouve souvent 2 places à 1/4 de la cote pour 5 à 7 partants, et 3 places à 1/5 à partir de 8. Les conditions de votre ticket font foi.'], ['Peut-on perdre de l’argent avec un cheval placé ?', 'Oui. La moitié jouée gagnant est perdue. Si la cote placé est inférieure à 2,00, le retour ne couvre pas les deux mises.'], ['Les non-partants et les ex æquo sont-ils pris en compte ?', 'Non. Les deux peuvent réduire la somme réellement payée.']]
    ]
  },
  dutch: {
    h: ['分散投注（Dutching）计算器', 'Dutching calculator', 'Calculadora de dutching', 'Calculateur de dutching'],
    t: ['Dutching 计算器：把投注额分给多个结果', 'Dutching Calculator: Split a Stake Across Outcomes', 'Calculadora de dutching: reparte tu apuesta', 'Calculateur de dutching : répartir sa mise'],
    p: ['把一笔钱分到同一场比赛的多个结果上，让任何一个命中时拿回的钱都一样。', 'Split one stake across several outcomes of the same event so that you get the same return whichever one wins.', 'Reparte un importe entre varios resultados del mismo evento para cobrar lo mismo acierte el que acierte.', 'Répartissez une mise entre plusieurs issues d’un même événement pour obtenir le même retour, quelle que soit celle qui passe.'],
    how: [
      ['每个结果分到的金额和它的隐含概率（1 ÷ 赔率）成正比。总额 100，赔率 3.00、4.50、6.00，分别投 46.15、30.77、23.08，任何一个命中都拿回 138.46。', '没有选中的结果发生时，全部投注都会输。如果覆盖了全部结果，隐含概率相加通常超过 100%，这时无论谁赢都是亏。'],
      ['Each outcome gets a share in proportion to its implied probability (1 ÷ odds). With 100 on odds of 3.00, 4.50 and 6.00, you stake 46.15, 30.77 and 23.08, and any of the three returns 138.46.', 'If an outcome you left out wins, you lose the whole stake. If you cover every outcome, the implied probabilities usually add up to more than 100%, so you lose whichever wins.'],
      ['Cada resultado recibe una parte proporcional a su probabilidad implícita (1 ÷ cuota). Con 100 y cuotas de 3.00, 4.50 y 6.00 apuestas 46.15, 30.77 y 23.08, y con cualquiera de los tres cobras 138.46.', 'Si sale un resultado que no cubriste, pierdes todo. Si cubres todos, las probabilidades suelen sumar más de 100 %, así que pierdes salga lo que salga.'],
      ['Chaque issue reçoit une part proportionnelle à sa probabilité implicite (1 ÷ cote). Avec 100 et des cotes de 3,00, 4,50 et 6,00, vous misez 46,15, 30,77 et 23,08, et chacune des trois rapporte 138,46.', 'Si une issue non couverte passe, vous perdez toute la mise. Si vous les couvrez toutes, les probabilités dépassent en général 100 % : vous perdez dans tous les cas.']
    ],
    q: [
      [['Dutching 能保证赚钱吗？', '不能。只有选中的结果之一发生才有派彩，而且同一家平台的赔率通常已经包含抽水。'], ['隐含概率合计是什么意思？', '各结果的 1 ÷ 赔率相加。低于 100% 时，任一选中的结果命中都有净赢；高于 100% 时一定亏。']],
      [['Does dutching guarantee a profit?', 'No. You are only paid if one of your picks wins, and the odds at a single bookmaker normally include a margin.'], ['What does the total implied probability mean?', 'It is the sum of 1 ÷ odds for your picks. Below 100%, any of your picks winning gives a profit. Above 100%, you lose even when one wins.']],
      [['¿El dutching garantiza ganancias?', 'No. Solo cobras si sale uno de tus resultados, y las cuotas de una misma casa suelen incluir margen.'], ['¿Qué significa la probabilidad implícita total?', 'Es la suma de 1 ÷ cuota de tus resultados. Por debajo de 100 % ganas si sale alguno; por encima, pierdes aunque aciertes.']],
      [['Le dutching garantit-il un gain ?', 'Non. Vous n’êtes payé que si l’une de vos issues passe, et les cotes d’un même bookmaker incluent en général une marge.'], ['Que signifie la probabilité implicite totale ?', 'C’est la somme des 1 ÷ cote de vos issues. Sous 100 %, vous gagnez si l’une d’elles passe ; au-dessus, vous perdez même en cas de réussite.']]
    ]
  }
};
Object.assign(STR, {
  calcs: ['投注计算器', 'Betting calculators', 'Calculadoras de apuestas', 'Calculateurs de paris sportifs'],
  tCalcs: ['投注计算器：串关、Lucky 15、each way 和赔率换算', 'Betting Calculators: Acca, Lucky 15, Each Way, Odds', 'Calculadoras de apuestas: combinadas, sistemas y cuotas', 'Calculateurs de paris : combiné, système et cotes'],
  calcsP: ['换算赔率，算串关、系统投注、each way 和分散投注的派彩。免费使用，不用注册。', 'Convert odds and work out returns for accumulators, system bets, each way bets and dutching. Free, with no sign-up.', 'Convierte cuotas y calcula el cobro de combinadas, sistemas, each way y dutching. Gratis y sin registro.', 'Convertissez des cotes et calculez le retour des combinés, systèmes, paris each way et dutching. Gratuit, sans inscription.'],
  calcMore: ['其他计算器', 'More calculators', 'Más calculadoras', 'Autres calculateurs'],
  calcHow: ['怎么算', 'How it works', 'Cómo se calcula', 'Comment ça marche'],
  calcNote: ['结果只是计算，没有扣除税费、佣金、退赛扣减和并列名次。计算器不会提高赢的机会。', 'Results are arithmetic only, before tax, commission, non-runner deductions and dead heats. A calculator does not improve your chances.', 'El resultado es solo un cálculo, sin impuestos, comisiones, deducciones por retirada ni empates. Una calculadora no mejora tus probabilidades.', 'Le résultat est un simple calcul, hors taxes, commissions, non-partants et ex æquo. Un calculateur n’améliore pas vos chances.'],
  legO: ['第 {n} 关赔率', 'Leg {n} odds', 'Cuota {n}', 'Cote {n}'], legR: ['第 {n} 关结果', 'Leg {n} result', 'Resultado {n}', 'Résultat {n}'],
  rW: ['赢', 'Won', 'Acertada', 'Gagnée'], rV: ['作废', 'Void', 'Anulada', 'Annulée'], rL: ['输', 'Lost', 'Fallada', 'Perdue'],
  addLeg: ['加一关', 'Add leg', 'Añadir selección', 'Ajouter une sélection'], cutLeg: ['减一关', 'Remove last leg', 'Quitar la última', 'Retirer la dernière'],
  addOut: ['加一个结果', 'Add outcome', 'Añadir resultado', 'Ajouter une issue'], cutOut: ['减一个结果', 'Remove last outcome', 'Quitar el último', 'Retirer la dernière'],
  outO: ['结果 {n} 的赔率', 'Outcome {n} odds', 'Cuota del resultado {n}', 'Cote de l’issue {n}'],
  comboO: ['总赔率', 'Combined odds', 'Cuota total', 'Cote totale'], allWin: ['全中的隐含概率', 'Implied chance that all win', 'Probabilidad implícita de acertar todo', 'Probabilité implicite de tout trouver'],
  sysT: ['投注类型', 'Bet type', 'Tipo de sistema', 'Type de système'], perBet: ['每注金额', 'Stake per bet', 'Importe por apuesta', 'Mise par pari'], lines: ['注数', 'Number of bets', 'Número de apuestas', 'Nombre de paris'], totS: ['总投注额', 'Total stake', 'Importe total', 'Mise totale'],
  sysN: ['{n}（{l} 场，{b} 注）', '{n} ({l} picks, {b} bets)', '{n} ({l} selecciones, {b} apuestas)', '{n} ({l} sélections, {b} paris)'],
  ewS: ['每边投注额', 'Stake each way', 'Importe por parte', 'Mise par partie'], ewF: ['名次折算', 'Place terms', 'Fracción de colocado', 'Fraction placé'], ewO: ['名次赔率', 'Place odds', 'Cuota de colocado', 'Cote placé'],
  ewW: ['跑赢', 'If it wins', 'Si gana', 'Si gagnant'], ewP: ['只进名次', 'If it only places', 'Si solo se coloca', 'Si placé seulement'], ewL: ['没进名次', 'If it does not place', 'Si no se coloca', 'Si non placé'],
  ewR: ['拿回 {r}，净赢 {w}', 'Returns {r}, profit {w}', 'Cobras {r}, ganancia {w}', 'Retour {r}, gain net {w}'],
  book: ['隐含概率合计', 'Total implied probability', 'Probabilidad implícita total', 'Probabilité implicite totale'], outS: ['投在结果 {n}', 'Stake on outcome {n}', 'Apuesta al resultado {n}', 'Mise sur l’issue {n}'], anyR: ['任一命中的派彩', 'Return if any wins', 'Cobro si acierta alguno', 'Retour si l’une passe'],
  bookBad: ['隐含概率合计超过 100%，即使命中也会亏。', 'The total is above 100%, so you lose even if one of these wins.', 'La suma supera el 100 %: pierdes aunque aciertes.', 'Le total dépasse 100 % : vous perdez même si l’une passe.'],
  badStake: ['请输入有效金额', 'Enter a valid stake', 'Introduce un importe válido', 'Saisissez une mise valide']
});
