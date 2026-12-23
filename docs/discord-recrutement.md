# Annonce de recrutement Discord

Dans ATYOM FC Stats, ouvrir Composition, choisir l’équipe puis Salons Discord.
Dans Commande de recrutement Discord, charger les rôles et salons, sélectionner
le rôle Staff et le salon d’annonce, puis activer /recrutement.

Le serveur est celui du salon Compo configuré pour l’équipe. Une équipe peut
utiliser cette commande par serveur Discord. Le bot doit pouvoir voir le salon,
y envoyer des messages et joindre des fichiers.

Dans Discord, le staff utilise `/recrutement joueur:@membre poste:MDC`.
Le numéro, le texte et la photo sont facultatifs. Dans le champ photo, joindre
une image PNG, JPG ou WebP fixe de 8 Mo maximum. Sans fichier joint, le bot
utilise la photo de profil Discord du membre. La photo personnalisée est utilisée
pour cette annonce uniquement. Un aperçu privé permet de publier ou d’annuler.
L’aperçu expire après 15 minutes.

Si la commande était déjà activée, la mise à jour est tentée lors de la
synchronisation quotidienne ou à la prochaine utilisation par le staff.
Dans ce dernier cas, la photo est disponible à la commande suivante.
Il est aussi possible de sélectionner « Mettre à jour la commande » dans les
réglages pour appliquer immédiatement les nouvelles options.

Le rôle configuré est contrôlé à chaque action. Pour masquer aussi la commande
aux autres membres, ouvrir les paramètres du serveur Discord, puis Intégrations,
ATYOM Club Bot et les autorisations de la commande /recrutement. Autoriser le rôle
Staff et désactiver l’accès des autres rôles. Les administrateurs peuvent toujours
voir les commandes dans Discord ; la vérification du rôle reste appliquée par le bot.

Le visuel associe la photo au logo et aux couleurs du club. Il ne modifie pas
la photo de profil du compte Discord. Aucun service externe de génération
d’images n’est utilisé.
