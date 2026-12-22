# Automatismes de composition

Les réglages se trouvent dans « Composition & débrief », sous « Automatismes de l’équipe ». Ils sont partagés par les membres du staff autorisés de l’équipe.

- Les suggestions apparaissent après le refus d’un titulaire. Elles privilégient les joueurs disponibles ayant déjà occupé le poste ou une position de la même ligne. Le staff confirme chaque remplacement.
- La relance, activée explicitement par équipe, mentionne les titulaires liés à Discord qui n’ont pas répondu. Elle est envoyée dans Compo pendant l’heure précédant la limite de confirmation de la session.
- Le sondage MVP, également activé explicitement, est publié à partir de 23 h, heure de Paris, pour les titulaires ayant confirmé leur présence. Deux titulaires confirmés au minimum sont nécessaires. Un sondage déjà publié est conservé.

Les envois automatiques nécessitent une composition publiée par le bot dans le salon Compo actuel. Les publications manuelles restent disponibles. Les statuts « À vérifier » demandent de contrôler Discord avant un nouvel envoi afin d’éviter les doublons.

Supabase Cron appelle toutes les dix minutes la route protégée de Vercel. Le secret partagé est conservé dans Supabase Vault et dans la variable sensible Vercel `ATYOM_AUTOMATION_SECRET`. La rotation doit mettre à jour les deux emplacements et être suivie d’un nouveau déploiement Vercel.
