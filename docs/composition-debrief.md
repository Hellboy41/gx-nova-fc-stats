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
