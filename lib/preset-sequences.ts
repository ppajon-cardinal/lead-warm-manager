import { type CreateCadenceInput } from "@/types/database";

export const PRESET_SEQUENCES: (CreateCadenceInput & { badge: string; targetMarket: string })[] = [
  {
    name: "Secuencia Receptivo US: Operadores High-End & Lujo",
    description: "Diseñada para Tour Operators de USA/Canadá especializados en itinerarios a medida de alta gama (Patagonia, Mendoza, Atacama).",
    badge: "Mercado USA / UK",
    targetMarket: "Norteamérica y Reino Unido (Inglés)",
    steps: [
      {
        step_order: 1,
        delay_days: 0,
        channel: "email",
        template_subject: "South America DMC Partnership for {{company_name}} — Exclusive 2026/2027 Portfolio",
        template_body: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6; max-width: 600px;">
  <div style="border-bottom: 2px solid #4f46e5; padding-bottom: 12px; margin-bottom: 20px;">
    <img src="https://latincoming.com/logo-email.png" alt="Latincoming DMC" style="height: 38px;" />
  </div>

  <h2 style="color: #0f172a; font-size: 18px; margin-bottom: 12px;">Hi {{first_name}},</h2>

  <p>I’ve been following the bespoke journeys <strong>{{company_name}}</strong> crafts for discerning travelers exploring South America.</p>

  <p>At <strong>Latincoming</strong>, we operate as the on-the-ground DMC partner for leading outbound tour operators, delivering seamless luxury FIT and small-group operations across Argentina, Chile, and neighboring destinations.</p>

  <div style="background-color: #f8fafc; border-left: 4px solid #4f46e5; padding: 14px; margin: 18px 0; border-radius: 4px;">
    <p style="margin: 0; font-weight: 600; color: #1e293b;">📋 Confidential B2B Resource for your product team:</p>
    <p style="margin: 6px 0 0 0;"><a href="{{resource_url}}" style="color: #4f46e5; text-decoration: underline; font-weight: 500;">Download our 2026/2027 Confidential Tariff & Signature Itineraries (PDF) &rarr;</a></p>
  </div>

  <p>Would you or someone on your product team be open to a brief 10-minute introductory call next week?</p>

  <p style="margin-top: 24px; color: #64748b; font-size: 13px;">
    Best regards,<br />
    <strong style="color: #0f172a;">Santiago de Latincoming</strong><br />
    Head of Inbound Partnerships | South America DMC
  </p>
</div>`,
      },
      {
        step_order: 2,
        delay_days: 3,
        channel: "linkedin_manual",
        template_subject: "Conexión LinkedIn + Mensaje personalizado",
        template_body: `Visitar el perfil de LinkedIn de {{first_name}} de {{company_name}}.
Enviar solicitud de conexión con la siguiente nota:

"Hi {{first_name}}, I sent you a quick note regarding Latincoming's DMC operations in South America. Would love to connect and share insights on new luxury routes in Patagonia & Mendoza."`,
      },
      {
        step_order: 3,
        delay_days: 4,
        channel: "email",
        template_subject: "Quick follow-up: Patagonia & Mendoza luxury routes for {{company_name}}",
        template_body: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6; max-width: 600px;">
  <div style="border-bottom: 2px solid #4f46e5; padding-bottom: 12px; margin-bottom: 20px;">
    <img src="https://latincoming.com/logo-email.png" alt="Latincoming DMC" style="height: 38px;" />
  </div>

  <h2 style="color: #0f172a; font-size: 18px; margin-bottom: 12px;">Hi {{first_name}},</h2>

  <p>I wanted to follow up briefly on my previous email. We are currently finalizing preferred wholesale allotments and private villa access in Mendoza and Southern Patagonia for next season.</p>

  <p>We work on a white-label basis, ensuring <strong>{{company_name}}</strong> retains full brand authority with 24/7 bilingual field support for your VIP clients.</p>

  <p>Here is direct access to our sample dossier in case it slipped your inbox: <a href="{{resource_url}}" style="color: #4f46e5; font-weight: 500;">{{resource_url}}</a>.</p>

  <p>Are you available for a 10-minute discovery chat this Thursday or Friday?</p>

  <p style="margin-top: 24px; color: #64748b; font-size: 13px;">
    Warm regards,<br />
    <strong style="color: #0f172a;">Santiago de Latincoming</strong>
  </p>
</div>`,
      },
      {
        step_order: 4,
        delay_days: 6,
        channel: "email",
        template_subject: "{{first_name}}, should we reconnect ahead of the next booking season?",
        template_body: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6; max-width: 600px;">
  <p>Hi {{first_name}},</p>

  <p>I know planning seasons are busy. If you are already fully covered with trusted incoming partners in South America, no worries at all.</p>

  <p>Whenever <strong>{{company_name}}</strong> requires a reliable partner for high-touch, complex itineraries or specialized FIT requests, feel free to keep our contact handy.</p>

  <p>Wishing you a stellar operating season ahead!</p>

  <p style="margin-top: 20px; color: #64748b; font-size: 13px;">
    Best,<br />
    <strong>Santiago de Latincoming</strong> | info@latincoming.com
  </p>
</div>`,
      },
    ],
  },
  {
    name: "Secuencia Agencias Europa: Aventura, Naturaleza & Trekking",
    description: "Especializada para agencias y operadores de Francia, Alemania y Europa que venden senderismo, naturaleza y expediciones en los Andes y Glaciares.",
    badge: "Mercado Europa",
    targetMarket: "Francia, Alemania, Suiza, Países Bajos",
    steps: [
      {
        step_order: 1,
        delay_days: 0,
        channel: "email",
        template_subject: "Partenariat réceptif Amérique du Sud pour {{company_name}} — Circuits Nature & Aventure",
        template_body: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6; max-width: 600px;">
  <div style="border-bottom: 2px solid #059669; padding-bottom: 12px; margin-bottom: 20px;">
    <img src="https://latincoming.com/logo-email.png" alt="Latincoming DMC" style="height: 38px;" />
  </div>

  <h2 style="color: #0f172a; font-size: 18px; margin-bottom: 12px;">Bonjour {{first_name}},</h2>

  <p>J'ai découvert avec beaucoup d'intérêt les séjours d'aventure que vous proposez chez <strong>{{company_name}}</strong>.</p>

  <p>En tant qu'agence réceptive (DMC) basée en Amérique du Sud, <strong>Latincoming</strong> gère les opérations terrestres de voyagistes européens exigeants en Patagonie, dans le désert d'Atacama et sur les routes de la Cordillère des Andes.</p>

  <div style="background-color: #f0fdf4; border-left: 4px solid #059669; padding: 14px; margin: 18px 0; border-radius: 4px;">
    <p style="margin: 0; font-weight: 600; color: #065f46;">🗺️ Fiche Technique & Itinéraires Découverte 2026/2027 :</p>
    <p style="margin: 6px 0 0 0;"><a href="{{resource_url}}" style="color: #059669; text-decoration: underline; font-weight: 500;">Consulter notre programme complet (PDF) &rarr;</a></p>
  </div>

  <p>Seriez-vous disponible pour un échange téléphonique de 10 minutes cette semaine afin d'étudier de futures coopérations ?</p>

  <p style="margin-top: 24px; color: #64748b; font-size: 13px;">
    Bien cordialement,<br />
    <strong style="color: #0f172a;">L'équipe Latincoming Receptivo</strong>
  </p>
</div>`,
      },
      {
        step_order: 2,
        delay_days: 4,
        channel: "email",
        template_subject: "Suivi: Capacité réceptive et réservations Patagonie 2026/2027",
        template_body: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6; max-width: 600px;">
  <p>Bonjour {{first_name}},</p>

  <p>Je me permets de revenir vers vous concernant les programmes de trekking et départs garantis que nous ouvrons pour la prochaine saison en Amérique du Sud.</p>

  <p>Nous disposons de guides francophones certifiés et d'une assistance francophone 24h/24 pour l'ensemble de vos voyageurs.</p>

  <p>Avez-vous 10 minutes ce jeudi pour en discuter brièvement ?</p>

  <p style="margin-top: 20px; color: #64748b; font-size: 13px;">
    Très cordialement,<br />
    <strong>Latincoming DMC</strong>
  </p>
</div>`,
      },
      {
        step_order: 3,
        delay_days: 5,
        channel: "linkedin_manual",
        template_subject: "Seguimiento en LinkedIn",
        template_body: `Buscar a {{first_name}} en LinkedIn y verificar el departamento de producto/compras de {{company_name}}.
Mandar mensaje breve: "Bonjour {{first_name}}, je vous ai transmis nos circuits réceptifs pour l'Amérique du Sud par email. Au plaisir d'échanger avec vos équipes produit."`,
      },
    ],
  },
  {
    name: "Secuencia Agencias Brasil / Latam: Nieve, Vinos & Escapadas VIP",
    description: "Enfocada en operadoras emisivas de Brasil y Latinoamérica interesadas en temporadas de esquí, enoturismo y compras en Argentina y Chile.",
    badge: "Mercado Brasil / Latam",
    targetMarket: "São Paulo, Rio de Janeiro, Curitiba, Latam",
    steps: [
      {
        step_order: 1,
        delay_days: 0,
        channel: "email",
        template_subject: "Tarifário DMC Confidencial para {{company_name}} — Temporada Neve & Vinhos",
        template_body: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6; max-width: 600px;">
  <div style="border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 20px;">
    <img src="https://latincoming.com/logo-email.png" alt="Latincoming DMC" style="height: 38px;" />
  </div>

  <h2 style="color: #0f172a; font-size: 18px; margin-bottom: 12px;">Olá {{first_name}}, tudo bem?</h2>

  <p>Acompanho o trabalho de excelência que a <strong>{{company_name}}</strong> realiza com passageiros brasileiros no Cone Sul.</p>

  <p>Aqui na <strong>Latincoming</strong>, atuamos como operadora receptiva (DMC) exclusiva para agências emissivas, com bloqueios garantidos em Bariloche, Ushuaia e vinícolas premium de Mendoza.</p>

  <div style="background-color: #f0f9ff; border-left: 4px solid #0284c7; padding: 14px; margin: 18px 0; border-radius: 4px;">
    <p style="margin: 0; font-weight: 600; color: #0369a1;">🍷 Tarifário B2B & Roteiros Exclusivos:</p>
    <p style="margin: 6px 0 0 0;"><a href="{{resource_url}}" style="color: #0284c7; text-decoration: underline; font-weight: 500;">Baixar PDF de Roteiros e Condições Especiais &rarr;</a></p>
  </div>

  <p>Você teria 10 minutinhos nesta semana para uma rápida conversa de alinhamento com nossa equipe comercial?</p>

  <p style="margin-top: 24px; color: #64748b; font-size: 13px;">
    Um abraço,<br />
    <strong style="color: #0f172a;">Equipe Latincoming Receptivo</strong>
  </p>
</div>`,
      },
      {
        step_order: 2,
        delay_days: 3,
        channel: "email",
        template_subject: "Oportunidade para a próxima temporada de inverno com {{company_name}}",
        template_body: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6; max-width: 600px;">
  <p>Olá {{first_name}},</p>

  <p>Passando apenas para saber se você conseguiu dar uma olhada no material que enviei sobre nossos roteiros de inverno e experiências em vinícolas.</p>

  <p>Estamos fechando as cotas prioritárias para operadores parceiros do Brasil.</p>

  <p>Podemos conversar 10 minutos amanhã?</p>

  <p style="margin-top: 20px; color: #64748b; font-size: 13px;">
    Abraço,<br />
    <strong>Latincoming DMC</strong>
  </p>
</div>`,
      },
    ],
  },
];
