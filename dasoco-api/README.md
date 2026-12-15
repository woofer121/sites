# Demandes de contact DASOCO

Les formulaires de dasoco.fr et de l’ancienne adresse Render envoient les demandes à `https://dasoco.fr/api/contact`. La boîte de réception est `contact@dasoco.fr` chez o2switch. Le champ « Répondre à » reprend l’adresse du visiteur.

## Production

Le site de production est dans `~/dasoco-web`. La synchronisation de la branche `main` vers `~/public_html` ne met pas à jour ce répertoire. Conserver les URL du domaine de production lors de la publication.

Le code Python de l’API se trouve dans `dasoco-api/api_app.py` sur la branche `migration-o2switch`. Passenger utilise `~/apps/dasoco-api`. Le serveur remet le message à la messagerie locale via `/usr/sbin/sendmail` avec un destinataire fixe. Aucun mot de passe de boîte mail n’est nécessaire dans le code. Les contrôles des champs, le champ piège et la limitation à huit demandes en quinze minutes restent actifs.

## Compatibilité

Le service Node.js `dasoco-mail` relaie les demandes des anciennes pages vers l’API de production. Il conserve son contrôle d’origine et ne transmet que les champs du formulaire. Les paramètres historiques de Resend, de Gmail et `CONTACT_TO` ne déterminent plus la destination. Ne pas supprimer les secrets d’autres services.

## Vérification

Depuis le formulaire, soumettre une demande identifiée comme test avec une adresse de réponse contrôlée. Vérifier la confirmation sur le site, la réception dans le webmail et le destinataire proposé pour la réponse. Vérifier également le lien de contact direct et la page de confidentialité.
