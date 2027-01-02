// Which icon fits a meal: every icon with the words people use for it, and the matching. Pure functions.

import type { Meal } from '@/lib/food';

/** Rank: 2 for a dish or a drink, 1.5 for a main that is often part of one, 1 for an ingredient or a side. */
export type FoodIcon = { id: string; label: string; group: string; rank: number; words: string[]; phrases: string[] };

// id, name, rank, single words (English, French, Tunisian), then phrases.
const LIST: Record<string, [string, string, number, string, string?][]> = {
  'Dishes': [
    ['couscous', 'Couscous', 2, 'couscous kosksi kousksi couscos', 'cous cous|mesfouf|borghol bulgur|semolina'],
    ['fish-couscous', 'Fish couscous', 2, '', 'couscous with fish|fish couscous|couscous poisson|couscous au poisson|couscous hout|kosksi bel hout'],
    ['makrouna', 'Red pasta', 2, 'makrouna maqrouna macaroni macaronis penne nwasser nouasser rechta hlalem', 'pasta with chicken|pates au poulet|makrouna salsa|red pasta'],
    ['carbonara', 'White pasta', 2, 'carbonara alfredo tagliatelle fettuccine linguine', 'white pasta|pates creme|creamy pasta|cream pasta'],
    ['pasta', 'Pasta', 2, 'pasta pastas pate pates spaghetti spaghettis bolognese bolognaise noodles ravioli tortellini'],
    ['lasagna', 'Lasagna or gratin', 2, 'lasagna lasagne lasagnes gratin moussaka', 'baked pasta|mac and cheese|gratin dauphinois|pates au four|lasagna or gratin'],
    ['rice-plate', 'Rice and meat', 2, 'kabsa biryani jerbi', 'rice with meat|riz viande|rouz jerbi|rice and chicken|chicken and rice|chicken rice|rice and meat'],
    ['kafteji', 'Kafteji', 2, 'kafteji keftaji kaftaji mechouia meshouia ratatouille tastira caponata', 'salade mechouia|slata mechouia|fried vegetables'],
    ['ojja', 'Ojja', 2, 'ojja oja chakchouka shakshouka shakshuka chakchoukha', 'omelette with tomato|eggs in tomato|merguez'],
    ['lablabi', 'Lablabi', 2, 'lablabi leblebi lablebi', 'chickpea chickpeas|pois chiches|hummus houmous homs'],
    ['brik', 'Brik', 2, 'brik bricks brick briks', 'brik a l\'oeuf|samsa samosa samoussa|spring roll nem nems'],
    ['tajine', 'Tunisian tajine', 2, 'tajine tagine tajin frittata quiche', 'omelette omelet|tunisian tajine'],
    ['mloukhia', 'Mloukhia', 2, 'mloukhia mloukhiya molokhia mloukia'],
    ['stew', 'Stew', 2, 'stew marqa marka mar9a ragout loubia fassoulia haricots jelbana bazin goulash chili tajine-marocain', 'white beans|beef stew|green peas|petits pois|pois|kammounia|madfouna'],
    ['chorba', 'Soup', 2, 'soup soupe chorba shorba harira velouté veloute bouillon broth', 'lentils lentilles lentil'],
    ['omelette', 'Omelette', 2, 'omelette omelet frittata3', 'scrambled eggs|oeufs brouilles'],
    ['breakfast', 'Breakfast plate', 2, 'breakfast ftour brunch petit-dejeuner', 'petit dejeuner|eggs and bread|eggs bread|eggs and toast|oeufs et pain|egg toast|bacon and eggs|breakfast plate'],
    ['stuffed-veg', 'Stuffed vegetables', 2, 'farci farcis mahchi mehchi dolma', 'stuffed peppers|stuffed pepper|felfel mahchi|legumes farcis|poivrons farcis|stuffed vegetables'],
    ['protein-bowl', 'Bowl', 2, 'bowl poke buddha quinoa boulgour', 'chicken bowl|rice bowl|salmon bowl'],
    ['mixed-salad', 'Tunisian salad', 2, 'slata houria', 'tunisian salad|salade tunisienne|greek salad|tuna salad|salade nicoise|caesar salad|salade cesar|chicken salad|slata tounsia'],
    ['salad', 'Salad', 2, 'salad salade slata salata'],
    ['paella', 'Paella', 2, 'paella risotto', 'fried rice|riz cantonais'],
    ['curry', 'Curry', 2, 'curry cari masala'],
    ['ramen', 'Ramen', 2, 'ramen noodle noodles nouilles pho'],
    ['sushi', 'Sushi', 2, 'sushi maki sashimi'],
    ['dumplings', 'Dumplings', 2, 'dumpling dumplings gyoza empanada'],
  ],
  'Grills and mains': [
    ['grilled-chicken', 'Chicken plate', 1.5, 'chicken poulet djej djaj turkey dinde escalope escalopes', 'grilled chicken|chicken breast|nuggets|chicken plate'],
    ['chicken-fries', 'Chicken and fries', 2, 'rotisserie', 'chicken and fries|chicken fries|poulet frites|roast chicken|poulet roti|fried chicken|poulet et frites|chicken and chips|chicken wings|wings'],
    ['schnitzel', 'Breaded escalope', 1.5, 'schnitzel cordon panee milanaise milanese', 'escalope panee|cordon bleu|breaded chicken|chicken nuggets|nuggets|crispy chicken|breaded escalope'],
    ['steak', 'Steak', 1.5, 'steak beef boeuf entrecote viande escalope lamb agneau allouch kefta', 'minced meat|grilled meat|cotelette'],
    ['steak-fries', 'Steak and fries', 2, '', 'steak frites|steak and fries|steak fries|steak and chips|viande frites|entrecote frites'],
    ['skewers', 'Skewers', 1.5, 'skewer skewers brochette brochettes barbecue bbq mechoui grillades shish yakitori', 'mixed grill'],
    ['merguez', 'Merguez and sausages', 1.5, 'merguez saucisse saucisses sausage sausages', 'merguez and sausages'],
    ['meatballs', 'Meatballs', 1.5, 'meatball meatballs boulettes kefta kofta keftedes banatage', 'minced meat balls'],
    ['grilled-fish', 'Fish plate', 1.5, 'fish poisson hout salmon saumon tuna thon dorade daurade loup sardine sardines', 'sea bass|sea bream|grilled fish|fish plate'],
    ['fried-calamari', 'Fried seafood', 2, 'calamari calamar calmars friture crevettes seafood kalamar', 'fruits de mer|fried fish|poisson frit|fish and chips|fried seafood'],
    ['shrimp', 'Shrimp', 1.5, 'shrimp shrimps prawn prawns crevette crevettes gambas'],
    ['ham', 'Ham', 1, 'bacon ham jambon salami charcuterie turkey-ham', 'jambon dinde'],
  ],
  'Sandwiches and fast food': [
    ['mini-pate', 'Savoury pastry', 2, 'pastie feuillete friand', 'mini pate|puff pastry|petits fours|mini quiche|mini feuillete|pate tunisien|pate sale|savoury pastry'],
    ['fricasse', 'Fricassé', 2, 'fricasse fricassee fricasser', 'sandwich tunisien'],
    ['mlawi', 'Mlawi', 2, 'mlawi malawi mlewi chapati chappati shawarma chawarma kebab doner libanais tacos wrap', 'makloub maqloub|durum'],
    ['sandwich', 'Sandwich', 2, 'sandwich sandwiches panini club casse-croute', 'casse croute'],
    ['burger', 'Burger', 2, 'burger burgers hamburger cheeseburger'],
    ['pizza', 'Pizza', 2, 'pizza pizzas'],
    ['fries', 'Fries', 1, 'fries frites chips'],
    ['hot-dog', 'Hot dog', 2, 'hotdog', 'hot dog'],
    ['pita', 'Pita', 2, 'pita gyros falafel', 'pain libanais'],
    ['burrito', 'Burrito', 2, 'burrito burritos wrap wraps fajita'],
    ['taco', 'Taco', 2, 'quesadilla nachos', 'mexican tacos'],
    ['popcorn', 'Popcorn', 2, 'popcorn'],
  ],
  'Breakfast and bread': [
    ['baguette', 'Baguette', 1, 'baguette bread pain khobz khobza tabouna', 'pain complet'],
    ['toast', 'Toast', 1, 'toast brioche', 'pain de mie|sliced bread|toast bread'],
    ['toast-spread', 'Bread with spread', 2, 'tartine tartines nutella confiture jam', 'bread and butter|bread with jam|pain beurre|bread and cheese|pain chocolat|peanut butter|avocado toast|bread with olive oil|bread with spread'],
    ['flatbread', 'Flatbread', 1, 'flatbread tortilla ftira naan', 'kesra'],
    ['croissant', 'Croissant', 2, 'croissant croissants viennoiserie', 'pain au chocolat'],
    ['pancakes', 'Pancakes', 2, 'pancake pancakes crepe crepes baghrir ghrayef'],
    ['waffle', 'Waffle', 2, 'waffle waffles gaufre gaufres'],
    ['egg', 'Egg', 1, 'egg eggs oeuf oeufs adham 3dham', 'boiled egg|hard boiled eggs'],
    ['fried-egg', 'Fried egg', 1, '', 'fried egg|fried eggs|eggs fried|oeuf au plat|oeufs au plat'],
    ['cheese', 'Cheese', 1, 'cheese fromage jben gruyere mozzarella feta ricotta'],
    ['butter', 'Butter', 1, 'butter beurre margarine zebda'],
    ['oats', 'Oats and cereal', 2, 'oats oatmeal avoine flocons cereal cereals cereales porridge granola muesli bsissa droo assida zgougou', 'corn flakes|oats and cereal'],
    ['yogurt', 'Yogurt', 1, 'yogurt yaourt yoghurt yopro skyr danone dessert', 'greek yogurt|fromage blanc|protein yogurt|creme dessert'],
    ['honey', 'Honey', 1, 'honey miel assal'],
  ],
  'Sweets': [
    ['makroudh', 'Oriental sweets', 2, 'makroudh makroud baklava baklawa baclava kaak bambalouni zlabia samsa halwa halva', 'oriental sweets|gateau oriental|ghraiba'],
    ['cake', 'Cake', 2, 'cake gateau tarte tiramisu cheesecake brownie pastry patisserie millefeuille eclair'],
    ['cupcake', 'Cupcake', 2, 'cupcake muffin muffins'],
    ['cookie', 'Cookie', 2, 'cookie cookies biscuit biscuits'],
    ['doughnut', 'Doughnut', 2, 'doughnut donut donuts beignet beignets yoyo bambalouni'],
    ['chocolate', 'Chocolate', 1, 'chocolate chocolat snickers twix kitkat kinder bounty'],
    ['candy', 'Candy', 1, 'candy candies bonbon bonbons sweets'],
    ['ice-cream', 'Ice cream', 2, 'icecream glace sorbet gelato', 'ice cream'],
    ['soft-ice', 'Soft ice', 2, '', 'soft ice cream|ice cream cone|cornet glace|soft ice'],
    ['flan', 'Flan', 2, 'flan custard creme-caramel pudding mhalbia', 'creme caramel'],
    ['sugar', 'Sugar', 1, 'sugar sucre sokkor sweetener'],
  ],
  'Drinks': [
    ['espresso', 'Espresso', 2, 'express espresso kahwa qahwa khawi', 'black coffee|coffee|cafe|cafe noir|capucin|ristretto|noisette'],
    ['cappuccino', 'Milky coffee', 2, 'cappuccino capuccino latte direct', 'cafe au lait|cafe creme|milk coffee|coffee with milk|flat white|macchiato|nescafe|milky coffee'],
    ['iced-coffee', 'Iced coffee', 2, '', 'iced coffee|ice coffee|cafe glace|freddo|frappe|frappuccino|iced latte'],
    ['mint-tea', 'Mint tea', 2, 'tea tay', 'thé menthe|green tea|mint tea|thé vert'],
    ['tea', 'Tea', 2, 'infusion tisane', 'black tea|herbal tea|thé noir|lipton'],
    ['water', 'Water', 2, 'water eau mai sparkling', 'sparkling water|eau gazeuse'],
    ['juice', 'Fresh juice', 2, 'juice jus smoothie citronnade lemonade limonade nectar', 'orange juice|jus orange|jus d\'orange|fresh juice'],
    ['soda', 'Soda', 2, 'soda cola coke coca pepsi fanta sprite boga selecto gazouz gazeuse hamoud', 'coca cola|soft drink|boisson gazeuse|zero'],
    ['energy-drink', 'Energy drink', 2, 'energy monster energisante redbull', 'red bull|energy drink|boisson energisante|pre workout'],
    ['milk', 'Milk', 2, 'milk lait hlib', 'glass of milk'],
    ['milk-drink', 'Milk drink', 2, 'candia lben leben raib laban kefir buttermilk', 'chocolate milk|lait chocolate|lait fermente|milkshake|milk drink'],
    ['protein-shake', 'Protein shake', 2, 'protein whey proteine proteines shaker gainer creatine', 'protein shake|shake proteine'],
    ['hot-chocolate', 'Hot chocolate', 2, '', 'hot chocolate|chocolat chaud'],
    ['beer', 'Beer', 2, 'beer biere celtia'],
    ['wine', 'Wine', 2, 'wine vin'],
    ['mocktail', 'Mocktail', 2, 'mojito cocktail mocktail'],
  ],
  'Fruit, veg and nuts': [
    ['fruit-salad', 'Fruit salad', 2, '', 'fruit salad|salade fruit|fruit bowl|mixed fruit|acai bowl'],
    ['dates', 'Dates', 1, 'dates datte dattes tmar degla', 'deglet nour|dried fruit|figs figues raisins'],
    ['red-apple', 'Red apple', 1, 'apple apples pomme pommes', 'red apple'],
    ['banana', 'Banana', 1, 'banana bananas banane bananes'],
    ['orange', 'Orange', 1, 'orange oranges tangerine mandarine clementine'],
    ['strawberry', 'Strawberry', 1, 'strawberry strawberries fraise fraises berries fruit fruits'],
    ['grapes', 'Grapes', 1, 'grape grapes raisin'],
    ['watermelon', 'Watermelon', 1, 'watermelon pasteque dellaa'],
    ['melon', 'Melon', 1, 'melon'],
    ['peach', 'Peach', 1, 'peach peaches peche abricot apricot nectarine'],
    ['pear', 'Pear', 1, 'pear poire'],
    ['mango', 'Mango', 1, 'mango mangue'],
    ['pineapple', 'Pineapple', 1, 'pineapple ananas'],
    ['kiwi', 'Kiwi', 1, 'kiwi'],
    ['cherries', 'Cherries', 1, 'cherry cherries cerise cerises'],
    ['lemon', 'Lemon', 1, 'lemon citron'],
    ['avocado', 'Avocado', 1, 'avocado avocat guacamole'],
    ['tomato', 'Tomato', 1, 'tomato tomatoes tomate tomates'],
    ['cucumber', 'Cucumber', 1, 'cucumber concombre courgette zucchini'],
    ['carrot', 'Carrot', 1, 'carrot carrots carotte carottes'],
    ['broccoli', 'Broccoli', 1, 'broccoli brocoli'],
    ['pepper', 'Pepper', 1, 'pepper peppers poivron felfel'],
    ['eggplant', 'Eggplant', 1, 'eggplant aubergine betenjen'],
    ['onion', 'Onion', 1, 'onion onions oignon oignons'],
    ['greens', 'Greens', 1, 'lettuce laitue spinach epinard epinards vegetables vegetable legumes veggies', 'green beans|haricots verts'],
    ['corn', 'Corn', 1, 'corn mais'],
    ['potato', 'Potato', 1, 'potato potatoes batata pomme-de-terre', 'pommes de terre|mashed potatoes|puree|boiled potatoes'],
    ['beans', 'Beans', 1, 'beans', 'red beans|kidney beans|foul'],
    ['mushroom', 'Mushroom', 1, 'mushroom mushrooms champignon champignons'],
    ['nuts', 'Nuts', 1, 'peanut peanuts cacahuete nuts almonds almond amandes walnuts cashew pistachio noix fruits-secs', 'mixed nuts|sunflower seeds'],
    ['olives', 'Olives', 1, 'olive olives zitoun oil huile zit', 'olive oil|huile olive'],
    ['rice', 'Rice', 1, 'rice riz roz', 'white rice|riz blanc'],
    ['sauce', 'Sauce', 1, 'sauce ketchup mayonnaise mayo mustard harissa vinaigrette dressing cream creme'],
  ],
  'Other': [
    ['plate', 'Plate', 1, ''],
    ['takeaway', 'Takeaway', 1, 'takeaway delivery leftovers'],
  ],
};

const SKIP = new Set('a an the of de du des la le les l d au aux en in on small big large little bit some homemade'.split(' '));
const JOIN = new Set('and with et avec plus w bel b'.split(' '));
const NOT = new Set('no without sans bla'.split(' '));

export const FOOD_ICONS: FoodIcon[] = Object.entries(LIST).flatMap(([group, rows]) =>
  rows.map(([id, label, rank, words, phrases]) => ({
    id,
    label,
    group,
    rank,
    words: words.split(' ').filter(Boolean).map(stem),
    phrases: (phrases ?? '').split('|').filter(Boolean).map((p) => tokens(p).map((t) => t.word).join(' ')),
  }))
);
const IDS = new Set(FOOD_ICONS.map((i) => i.id));

function stem(word: string) {
  const w = word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe');
  return w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w;
}

/** The words that matter, in order; `side` marks what comes after “with” or a comma. */
function tokens(name: string) {
  const out: { word: string; side: boolean }[] = [];
  let side = false;
  let skip = false;
  for (const raw of name.toLowerCase().normalize('NFC').replace(/œ/g, 'oe').match(/[\p{L}\p{N}]+|[,+&(/]/gu) ?? []) {
    if (!/[\p{L}\p{N}]/u.test(raw) || JOIN.has(raw)) {
      side = out.length > 0;
      skip = false;
    } else if (NOT.has(raw)) skip = true;
    else if (raw === 'thé' || raw === 'thés') out.push({ word: 'tea', side });
    else if (/^pâtés?$/.test(raw)) out.push({ word: 'pastie', side }); // not “pâtes”
    else if (SKIP.has(raw)) continue;
    else if (skip) skip = false;
    else out.push({ word: stem(raw), side });
  }
  return out;
}

/** The icon that fits a name best, or null. A dish beats its ingredients, longer matches beat shorter, and the first food named is the main one. */
export function matchIcon(name: string): string | null {
  const list = tokens(name);
  let best: { id: string; score: number } | null = null;
  for (const icon of FOOD_ICONS) {
    for (let i = 0; i < list.length; i++) {
      const at = icon.rank * 50 - i * 4 - (list[i].side ? 40 : 0);
      let score = icon.words.includes(list[i].word) ? at + 15 : 0;
      for (const phrase of icon.phrases) {
        const words = phrase.split(' ');
        if (words.every((w, k) => list[i + k]?.word === w)) score = Math.max(score, at + words.length * 20);
      }
      if (score > (best?.score ?? 0)) best = { id: icon.id, score };
    }
  }
  return best?.id ?? null;
}

/** A meal's icon: the chosen one, else by its name, else by what gives it most of its calories. */
export function iconOf(meal: Pick<Meal, 'name' | 'items'> & { icon?: string | null }): string {
  if (meal.icon && IDS.has(meal.icon)) return meal.icon;
  const biggest = [...meal.items].sort((a, b) => b.kcal - a.kcal)[0];
  return matchIcon(meal.name) ?? (biggest && matchIcon(biggest.name)) ?? 'plate';
}
