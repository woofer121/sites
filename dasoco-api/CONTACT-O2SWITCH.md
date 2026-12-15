# Formulaire DASOCO sur o2switch

Le formulaire public dépose la demande dans une base SQLite privée avant tout envoi. Le serveur tente deux remises directes, sans transfert du compte mail. L'adresse du demandeur sert au champ Reply-To, pas à l'adresse d'expédition. Le succès HTTP signifie que le transport de l'hébergeur a accepté les deux remises, et ne constitue pas un accusé de réception distant.

Déployer ensemble `api_app.py` et `contact_delivery.py` dans l'application Passenger, puis demander son redémarrage. Le répertoire d'état privé est `~/.dasoco-contact` (0700), configurable par `DASOCO_CONTACT_STATE`. Placer l'adresse du second destinataire dans `secondary-recipient` (0600), une adresse sur une ligne. Ne jamais versionner ce fichier, `outbox.sqlite3`, ou de données de prospects.

Lancer `contact_delivery.py` avec le Python de l'application toutes les cinq minutes comme tâche du compte. Il ne retente que les envois non acceptés, au maximum huit tentatives par boîte. Les demandes en échec restent conservées après épuisement des tentatives. Le transport utilise le service Exim local d'o2switch et son relais SMTP ; aucun mot de passe n'est requis dans l'application. Si les emails ne sont pas signés malgré un DNS DKIM valide, vérifier l'état de la signature dans cPanel (Email Deliverability).

Après déploiement, vérifier une soumission publique, les deux boîtes de réception, le Reply-To et les résultats SPF, DKIM et DMARC dans les en-têtes.
