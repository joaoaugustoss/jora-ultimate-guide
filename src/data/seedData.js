import appsScriptRaw from '../../apps-script/Code.gs?raw';

export const GOOGLE_SHEET_ID = '1vFL29HS4asVC_gOqSYflGipNp0GhN21bWrfiNwC5du0';
export const GOOGLE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${GOOGLE_SHEET_ID}/edit`;
export const APPS_SCRIPT_CODE = appsScriptRaw;

export const FOOD_CATEGORIES = ['Restaurante', 'Bar', 'Hamburgueria', 'Café / Lanche'];
export const MOVIE_TYPES = ['Filme', 'Série', 'Documentário', 'Animação'];
export const MOVIE_PLATFORMS = ['Netflix', 'Prime Video', 'Max', 'Disney+', 'Apple TV+', 'Cinema', 'MUBI', 'Outro'];
export const GIFT_RECIPIENTS = ['Para Ela', 'Para Ele', 'Para Nós'];
export const GIFT_OCCASIONS = ['Aniversário', 'Dia dos Namorados', 'Natal', 'Casamento / Casa Nova', 'Surpresa', 'Outro'];
export const GIFT_PRIORITIES = ['Alta', 'Média', 'Baixa'];

const SEED_TIMESTAMP = '2026-12-05T19:00:00Z';

export function getInitialSeedData() {
  const wishlistPlaces = [
    // BAR
    { id: 'fp-padrin', name: 'Padrin', category: 'Bar' },
    { id: 'fp-vira-lata', name: 'Vira Lata', category: 'Bar' },
    { id: 'fp-nicolau', name: 'Nicolau', category: 'Bar' },
    // RESTAURANTE
    { id: 'fp-ninita', name: 'Ninita', category: 'Restaurante' },
    { id: 'fp-macareu', name: 'Macaréu', category: 'Restaurante' },
    { id: 'fp-gata-gorda', name: 'Gata Gorda', category: 'Restaurante' },
    { id: 'fp-birosca', name: 'Birosca', category: 'Restaurante' },
    { id: 'fp-hacienda-1979', name: 'Hacienda 1979', category: 'Restaurante' },
    { id: 'fp-pasta-lab', name: 'Pasta Lab', category: 'Restaurante' },
    { id: 'fp-osterita-papa', name: 'Osterita Papá', category: 'Restaurante' },
    { id: 'fp-camburi', name: 'Camburi', category: 'Restaurante' },
    { id: 'fp-okinaki', name: 'Okinaki', category: 'Restaurante' },
    { id: 'fp-taste-vin', name: 'Taste Vin', category: 'Restaurante' },
    { id: 'fp-parallel', name: 'Parallel', category: 'Restaurante' },
    { id: 'fp-popolare', name: 'Popolare', category: 'Restaurante' },
    { id: 'fp-cantina-piacenza', name: 'Cantina Piacenza', category: 'Restaurante' },
    { id: 'fp-casa-azeite', name: 'Casa Azeite', category: 'Restaurante' },
    { id: 'fp-gurume', name: 'Gurumê', category: 'Restaurante' },
    { id: 'fp-adega-steakhouse', name: 'Adega Steakhouse', category: 'Restaurante' },
    { id: 'fp-baby-beef', name: 'Baby Beef', category: 'Restaurante' },
    // HAMBURGUERIA
    { id: 'fp-sal-15', name: 'Sal 15', category: 'Hamburgueria' },
    { id: 'fp-zonzo', name: 'Zonzo', category: 'Hamburgueria' },
    { id: 'fp-nimbos', name: 'Nimbos', category: 'Hamburgueria' },
    // CAFÉ / LANCHE
    { id: 'fp-rebobina', name: 'Rebobina', category: 'Café / Lanche' },
  ].map((item) => ({
    ...item,
    status: 'wishlist',
    rating: 0,
    review: '',
    favorite: false,
    tags: '',
    wouldReturn: '',
    neighborhood: '',
    priceRange: '',
    addedBy: 'JoRa',
    visitedDate: '',
    updatedAt: SEED_TIMESTAMP,
  }));

  const reviewedPlaces = [
    {
      id: 'fp-pacato',
      name: 'Pacato',
      category: 'Restaurante',
      status: 'visited',
      rating: 5,
      review:
        'Um dos meus favoritos até então, entradinha de bolinho de galinhada gostosinha mas ok, e o brilho foi do prato principal (meu: cupim com molho de doce de leite, creme de milho e farofa de maracujá) e o do joão foi uma carne muuuuito saborosa com mandioca. Sobremesa foi ok, queria ter pedido outra (ps: estávamos lotados pra aproveitar tb) ps/2: telha de pão de queijo gostosa tb',
      favorite: true,
      tags: 'Favorito, Prato Principal Incrível',
      wouldReturn: 'Com certeza',
    },
    {
      id: 'fp-maru',
      name: 'Maru',
      category: 'Restaurante',
      status: 'visited',
      rating: 5,
      review: 'Perfeito, impecável, tudo gostoso e vibe top. Pra voltar mil vezes',
      favorite: true,
      tags: 'Favorito, Impecável, Vibe Top',
      wouldReturn: 'Com certeza',
    },
    {
      id: 'fp-la-traviata',
      name: 'La Traviata',
      category: 'Restaurante',
      status: 'visited',
      rating: 4.5,
      review:
        'Mega romântico também, comida bem saborosinha, e um custo benefício bom também, principalmente pensando em duo gourmet. Um lugar perfeito pra um date (ir cedo, pq é pequeno e enche)',
      favorite: true,
      tags: 'Romântico, Duo Gourmet, Date Perfeito',
      wouldReturn: 'Com certeza',
    },
    {
      id: 'fp-glouton',
      name: 'Glouton',
      category: 'Restaurante',
      status: 'visited',
      rating: 4,
      review:
        'Comida muito saborosa, entradinha de rolinho primavera bem croncante, e lembro do meu prato principal não ser tão bom assim e ser um pouco enjoativo. A sobremesa foi IMPECÁVEL',
      favorite: false,
      tags: 'Sobremesa Impecável, Entrada Crocante',
      wouldReturn: 'Talvez',
    },
    {
      id: 'fp-vila-chalezinho',
      name: 'Vila Chalezinho',
      category: 'Restaurante',
      status: 'visited',
      rating: 4,
      review:
        'Mega romântico, pratos OK, fondue muito bom (lá é mais pra der fondue mesmo). Perfeito pra voltar no frio',
      favorite: false,
      tags: 'Romântico, Fondue, Voltar no Frio',
      wouldReturn: 'Com certeza',
    },
    {
      id: 'fp-patria',
      name: 'Pátria',
      category: 'Restaurante',
      status: 'visited',
      rating: 4,
      review:
        'Cozinha brasileira, mas pratos gostosos. Poucos opções democráticas, mas o que tinha era saboroso',
      favorite: false,
      tags: 'Cozinha Brasileira',
      wouldReturn: 'Talvez',
    },
    {
      id: 'fp-o-italiano',
      name: 'O Italiano',
      category: 'Restaurante',
      status: 'visited',
      rating: 3.5,
      review:
        'Comida boa, mas não acho nada extraordinário. Gostei mais da experiência de ir de dia, pra mim o brilho de lá e o espaço',
      favorite: false,
      tags: 'Ir de Dia, Espaço Lindo',
      wouldReturn: 'Talvez',
    },
    {
      id: 'fp-babel',
      name: 'Babel',
      category: 'Restaurante',
      status: 'visited',
      rating: 3,
      review: 'Gostosa a vibe do lugar, mas nada de extraordinário na comida',
      favorite: false,
      tags: 'Vibe Boa',
      wouldReturn: 'Talvez',
    },
    {
      id: 'fp-est-est-est',
      name: 'Est Est Est',
      category: 'Restaurante',
      status: 'visited',
      rating: 3,
      review:
        'Basiquinho. Não é ruim, mas também não é extraordinário. Pedi um carbonara GIGANTE, que tava ok. O ambiente é OK também. No geral, é apenas um OK mesmo.',
      favorite: false,
      tags: 'Italiano, Porção Grande',
      wouldReturn: 'Talvez',
    },
    {
      id: 'fp-nino',
      name: 'Nino',
      category: 'Restaurante',
      status: 'visited',
      rating: 2.5,
      review:
        'Foi um pouco decepcionante, nada nós amamos muito. Ir no nineto (que é do mesmo grupo, com a proposta de ser mais simples) já seria suficiente',
      favorite: false,
      tags: 'Italiano',
      wouldReturn: 'Passo',
    },
    {
      id: 'fp-nonna-carmela',
      name: 'Nonna Carmela',
      category: 'Restaurante',
      status: 'visited',
      rating: 2,
      review:
        'Eu ODIEI o prato que eu comi, não lembro da entrada. Acho que pode ter sido azar pela minha escolha, lembro de ser enjoativo talvez? Talvez valha dar outra chance no futuro, mas só depois de ir em vários outros',
      favorite: false,
      tags: 'Italiano, Segunda Chance',
      wouldReturn: 'Talvez',
    },
  ].map((item) => ({
    ...item,
    neighborhood: '',
    priceRange: '',
    addedBy: 'JoRa',
    visitedDate: '',
    updatedAt: SEED_TIMESTAMP,
  }));

  return {
    food: [...reviewedPlaces, ...wishlistPlaces],
    movies: [],
    gifts: [],
  };
}
