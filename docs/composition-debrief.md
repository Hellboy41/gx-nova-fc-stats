# Composition et débrief

La page /composition regroupe le terrain interactif, les disponibilités, les invités et le débrief par équipe et par date. Les utilisateurs limités à cet espace sont redirigés vers cette page et leurs appels aux autres API sont refusés.

## Mise en service

Sur Vercel Preview, la page charge les effectifs existants en lecture seule. Les brouillons sont enregistrés dans le stockage de session de l’onglet. La publication Discord et les écritures serveur sont désactivées. Ce mode permet de tester le terrain et les aperçus PNG sans migration de la base de production.

1. Appliquer la migration Supabase team_composition_workspace sur le projet associé à cette instance GX NØVA avant de déployer le code.
2. Dans Paramètres et accès, attribuer le périmètre « Composition et débrief uniquement » aux comptes Staff concernés, puis sélectionner leurs équipes. Un compte Viewer conserve la lecture seule.
3. Depuis la page Composition et débrief, un administrateur ouvre Salons Discord et renseigne les webhooks des salons Compo et Débrief pour chaque équipe. Les URL sont chiffrées avec ATYOM_DISCORD_WEBHOOK_KEY, déjà utilisé par les publications Discord de la plateforme.
4. Si la recherche de membres est souhaitée, configurer DISCORD_BOT_TOKEN côté serveur. Le bot doit être présent sur le serveur du webhook Compo et disposer des autorisations nécessaires à la recherche de membres. La saisie manuelle fonctionne sans bot.

## Utilisation

- Sélectionner l’équipe et la date. Une nouvelle session reprend la composition et l’effectif disponibles sur la plateforme. Pour une session existante, l’import permet de récupérer les changements de l’effectif et des disponibilités du programme GX NØVA.
- Cliquer sur un poste, puis choisir un joueur. Le terrain est actualisé immédiatement. Choisir un remplaçant à ce poste le fait passer titulaire et place le joueur sortant sur le banc.
- Ajouter les invités dans Disponibilités. Les invités enregistrés restent disponibles pour les prochaines sessions. Le retrait d’un invité de la liste conserve les sessions déjà enregistrées.
- Enregistrer la session, puis publier dans le salon Compo. Les modifications enregistrées actualisent le message Compo déjà publié. Le débrief se republie avec Actualiser Discord. Un échec Discord est affiché et peut être relancé avec Actualiser Discord.
- Renseigner le bilan, le message du staff, les points forts, les axes de progrès et les notes. L’aperçu PNG est disponible avant publication dans Débrief. Les appréciations sont rédigées par le staff.
- Les sessions de cette page sont enregistrées par date. Les modifications des anciennes pages de composition ne sont reprises qu’avec l’import explicite. Les messages Discord ne sont pas envoyés depuis les déploiements de prévisualisation.

## Vérifications

Exécuter npm run test:composition et npm run build. Sur l’environnement de production, vérifier les droits avec un compte Staff dédié, puis configurer des webhooks de test avant de publier.

## Affiche AY NOVA et annonce Discord

La composition de l’instance historique utilise le logo AY NOVA et une affiche avec terrain, maillots, postes et banc. Le formulaire de publication permet de régler la compétition, l’heure du rendez-vous, la limite de confirmation, le lien des consignes et la mention @everyone. La date et le dispositif proviennent de la session. Le message Compo déjà publié est actualisé après enregistrement. La mention est autorisée à la création si la case est cochée. Les modifications suivantes n’envoient pas de nouvelle notification.

## Disponibilités Discord

1. Appliquer les deux migrations de composition et de disponibilités sur la base de l’instance avant le déploiement en production.
2. Créer une application Discord et installer son bot sur le serveur. Le bot doit voir le salon Disponibilités et pouvoir y envoyer des messages. La recherche de membres dépend des autorisations et des intents requis par Discord.
3. Renseigner côté serveur dans Vercel les variables DISCORD_BOT_TOKEN et DISCORD_APPLICATION_PUBLIC_KEY. Le token et la clé publique doivent appartenir à la même application. Garder le token secret.
4. Dans le portail développeur Discord, définir l’URL des interactions sur https://gx-nova-fc-stats.vercel.app/api/discord/interactions . Si l’application possède déjà un gestionnaire d’interactions, utiliser une application dédiée ou intégrer la route au gestionnaire existant.
5. Dans Salons Discord, configurer le webhook Compo et saisir l’identifiant du salon texte Disponibilités du même serveur. Configurer aussi le webhook Débrief si nécessaire.
6. Dans Disponibilités, enregistrer la session puis publier la collecte. Les joueurs répondent avec les boutons Disponible, Incertain et Absent avant la limite de confirmation. Une nouvelle réponse remplace la précédente.
7. À la première réponse, associer le compte Discord au joueur existant ou créer un invité, puis enregistrer. Les associations sont réutilisées pour les sessions suivantes. Les réponses des joueurs associés sont reprises au chargement et vérifiées périodiquement. Enregistrer pour conserver les changements.

Les routes d’interaction vérifient la signature Discord et le salon, le serveur, le message et l’heure de clôture de la collecte. Les réponses sont personnelles et les comptes sont identifiés par leur ID Discord. En aperçu Vercel, aucune collecte ni publication réelle n’est effectuée.

## Sélection directe des salons avec le bot

Après installation d’ATYOM Club Bot et configuration des deux variables Discord, un administrateur ouvre Salons Discord puis Afficher les serveurs Discord. Il choisit le serveur et trois salons texte distincts, puis enregistre. Les publications utilisent alors le bot. Les webhooks restent disponibles comme autre mode de publication.

Le bot doit pouvoir voir les salons, envoyer des messages et joindre des fichiers. Les intégrations de liens sont nécessaires pour afficher les images dans les messages. La mention @everyone dépend aussi des permissions du bot dans le salon. Une modification de mode ou de salon nécessite une publication manuelle pour créer le nouveau message.
