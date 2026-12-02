import { type CreateCadenceInput } from "@/types/database";

export const PRESET_SEQUENCES: (CreateCadenceInput & { badge: string; targetMarket: string })[] = [
  {
    name: "Secuencia Receptivo US: Operadores High-End & Lujo",
    description: "Conversacional y 1 a 1 para Tour Operators de USA/Canadá especializados en Patagonia, Mendoza y Atacama.",
    badge: "Mercado USA / UK",
    targetMarket: "Norteamérica y Reino Unido (Inglés)",
    steps: [
      {
        step_order: 1,
        delay_days: 0,
        channel: "email",
        template_subject: "Quick question about {{company_name}} in South America",
        template_body: `Hi {{first_name}},

I've been looking at the South America itineraries {{company_name}} puts together and really liked your approach to tailor-made travel.

We operate on the ground as a boutique DMC in Argentina and Chile, working quietly behind the scenes for outbound operators on private FIT and small-group trips.

Would it be helpful if I sent over a brief overview of our 2026/2027 routes and net rates, or are you already fully set with your current local partners?

Best regards,
Verónica Bravo`,
      },
      {
        step_order: 2,
        delay_days: 3,
        channel: "linkedin_manual",
        template_subject: "Conexión LinkedIn + Mensaje personalizado",
        template_body: `Visitar el perfil de LinkedIn de {{first_name}} de {{company_name}}.
Enviar solicitud de conexión con la siguiente nota:

"Hi {{first_name}}, I dropped you a quick email earlier this week about ground operations in Patagonia & Mendoza. Would love to connect here as well."`,
      },
      {
        step_order: 3,
        delay_days: 4,
        channel: "email",
        template_subject: "Re: Quick question about {{company_name}} in South America",
        template_body: `Hi {{first_name}},

Just circling back briefly in case my previous note got buried.

We're wrapping up preferred lodge and winery allocations in Mendoza and Patagonia for the upcoming season, and I thought {{company_name}} might find our sample dossier useful as a reference:
{{resource_url}}

No rush at all — if you ever need a reliable second option on the ground, happy to jump on a quick 10-minute chat.

Warm regards,
Verónica`,
      },
      {
        step_order: 4,
        delay_days: 6,
        channel: "email",
        template_subject: "Should I close the loop, {{first_name}}?",
        template_body: `Hi {{first_name}},

I know planning seasons get hectic, so I don't want to crowd your inbox.

If you're already covered for South America right now, no problem at all — just let me know if you'd prefer I check back next season instead.

Wishing {{company_name}} a great season ahead!

Best,
Verónica`,
      },
    ],
  },
  {
    name: "Secuencia Agencias Europa: Aventura, Naturaleza & Trekking",
    description: "Tono cercano 1 a 1 en francés/europeo para agencias de naturaleza y expediciones en los Andes y Patagonia.",
    badge: "Mercado Europa",
    targetMarket: "Francia, Alemania, Suiza, Países Bajos",
    steps: [
      {
        step_order: 1,
        delay_days: 0,
        channel: "email",
        template_subject: "Petit mot concernant l'Amérique du Sud — {{company_name}}",
        template_body: `Bonjour {{first_name}},

J'ai parcouru avec intérêt les voyages nature et aventure que vous proposez chez {{company_name}}.

Nous sommes une agence réceptive locale basée en Amérique du Sud et accompagnons des voyagistes européens sur la Patagonie, l'Atacama et les Andes (en marque blanche, avec guides francophones).

Est-ce que cela aurait du sens que je vous partage quelques idées d'itinéraires pour la prochaine saison, ou travaillez-vous déjà de façon exclusive avec un partenaire sur place ?

Bien cordialement,
Verónica Bravo`,
      },
      {
        step_order: 2,
        delay_days: 4,
        channel: "email",
        template_subject: "Re: Petit mot concernant l'Amérique du Sud",
        template_body: `Bonjour {{first_name}},

Je me permets une courte relance suite à mon message précédent.

Je vous laisse ici l'accès direct à notre fiche de parcours 2026/2027 si jamais vous souhaitez y jeter un œil à tête reposée :
{{resource_url}}

Si vous souhaitez en discuter 10 minutes par téléphone la semaine prochaine, faites-moi signe.

Très cordialement,
Verónica`,
      },
      {
        step_order: 3,
        delay_days: 5,
        channel: "linkedin_manual",
        template_subject: "Seguimiento en LinkedIn",
        template_body: `Buscar a {{first_name}} en LinkedIn y verificar el departamento de producto/compras de {{company_name}}.
Mandar mensaje breve: "Bonjour {{first_name}}, je vous ai envoyé un petit mot par email au sujet de nos opérations en Amérique du Sud. Au plaisir d'échanger."`,
      },
    ],
  },
  {
    name: "Secuencia Agencias Brasil / Latam: Nieve, Vinos & Escapadas",
    description: "Tono ameno y humano 1 a 1 para operadoras de Brasil y Latam interesadas en nieve y enoturismo en Argentina/Chile.",
    badge: "Mercado Brasil / Latam",
    targetMarket: "São Paulo, Rio de Janeiro, Curitiba, Latam",
    steps: [
      {
        step_order: 1,
        delay_days: 0,
        channel: "email",
        template_subject: "Parceria no Cone Sul — {{company_name}}",
        template_body: `Olá {{first_name}}, tudo bem?

Vi o trabalho que vocês vêm fazendo na {{company_name}} com passageiros brasileiros e quis te mandar uma mensagem rápida.

Aqui na operação receptiva, cuidamos do atendimento local em Bariloche, Ushuaia e Mendoza para agências parceiras, sempre com suporte próximo em português.

Faz sentido eu te enviar nosso material com as opções da próxima temporada de neve e vinhos, ou vocês já estão com a operação fechada por aqui?

Um abraço,
Verónica Bravo`,
      },
      {
        step_order: 2,
        delay_days: 4,
        channel: "email",
        template_subject: "Re: Parceria no Cone Sul — {{company_name}}",
        template_body: `Olá {{first_name}},

Passando rapidinho caso o e-mail anterior tenha ficado perdido na caixa de entrada.

Deixo aqui o link direto para você consultar nossos roteiros de inverno e vinícolas quando tiver um tempinho:
{{resource_url}}

Se quiser bater um papo de 10 minutos esta semana para trocar ideias, me avise qual horário funciona melhor para você.

Abraço,
Verónica`,
      },
    ],
  },
];
