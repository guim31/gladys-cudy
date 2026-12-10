# Cudy

Suivez votre routeur **Cudy** dans Gladys Assistant : qui est à la maison, l'état du WAN et
d'Internet, les appareils connectés et leurs débits, et, sur les routeurs 4G/5G, le réseau mobile,
son opérateur et son signal. Tout reste sur votre réseau local : l'intégration lit l'interface web
du routeur, comme votre navigateur, et n'y modifie jamais rien.

Développée sans le matériel : vos retours sont les bienvenus, dans
[les issues du projet](https://github.com/guim31/gladys-cudy/issues). Cette intégration n'est pas
affiliée à Cudy.

## Aperçu

- **Présence** : chaque appareil choisi (un téléphone, un ordinateur, un NAS câblé) devient un
  capteur de présence, présent tant que le routeur le voit connecté, en Wi-Fi, sur le mesh ou par
  câble.
- **Routeur** : WAN connecté, le nombre d'appareils connectés, les débits descendant et montant
  cumulés des appareils, la version du firmware.
- **4G/5G** (séries LT et P) : 4G/5G connectée, le type de réseau mobile, l'opérateur, le signal en
  barres, le RSRP et le SINR.
- **Scènes** : un appareil suivi est arrivé ou parti, Internet coupé et rétabli, une nouvelle
  adresse IP publique ; une action qui lit le routeur et passe ses valeurs aux étapes suivantes.
- **Widgets** : le routeur Cudy, et les appareils présents.
- **Lecture seule** : aucune commande, rien n'est jamais écrit sur le routeur.

## Prérequis

- Un routeur, un système mesh ou un routeur 4G/5G Cudy avec le **firmware Cudy** (l'interface web
  au logo Cudy, à `http://192.168.10.1` par défaut). Les trois modes de connexion de ce firmware
  sont pris en charge : l'ancien formulaire simple, le formulaire salé des séries LT et P, et le
  formulaire chiffré des firmwares 2.5 et suivants.
- Le **mot de passe** de l'interface web (l'utilisateur est `admin`).
- Gladys Assistant **5.1.0** ou plus récent.
- Un routeur Cudy passé sous **OpenWrt officiel** n'a plus le firmware Cudy : utilisez plutôt
  [l'intégration OpenWrt](https://github.com/guim31/gladys-openwrt).

## Configuration

- **Adresse du routeur** : l'adresse IP de l'interface web, `192.168.10.1` sauf si vous l'avez
  changée. Ajoutez `:port` au besoin, ou `https://` si vous avez activé le HTTPS (le certificat
  auto-signé du routeur est accepté).
- **Identifiant** : `admin`.
- **Mot de passe** : le mot de passe de l'interface web.
- **Intervalle de rafraîchissement** : de 30 secondes à 5 minutes (1 minute par défaut).
- **Délai de départ (minutes)** : un appareil qui n'est plus vu ne compte comme absent qu'après ce
  délai (5 minutes par défaut) : un téléphone en veille quitte le Wi-Fi quelques minutes sans
  quitter la maison.
- **Langue des noms** : langue des noms d'appareils et de fonctionnalités, fixés quand un appareil
  est ajouté (français par défaut).

Cliquez sur **Tester la connexion** après avoir enregistré : le compte rendu donne le modèle, le
firmware, le WAN, l'adresse publique, le réseau mobile et le nombre d'appareils.

## Appareils

Ouvrez l'onglet **Découverte** de l'intégration, puis ajoutez le routeur et les appareils à suivre.

### Le routeur

Chaque fonctionnalité apparaît dès que le routeur a donné sa valeur :

| Fonctionnalité                 | Valeur                                                |
| ------------------------------ | ----------------------------------------------------- |
| WAN connecté                   | 1 tant que le lien WAN est établi                     |
| 4G/5G connectée                | 1 tant que le lien mobile est établi (séries LT et P) |
| Appareils connectés            | appareils de la liste du routeur                      |
| Débit descendant des appareils | somme des débits descendants des appareils, en Mbit/s |
| Débit montant des appareils    | somme des débits montants des appareils, en Mbit/s    |
| Type de réseau mobile          | 4G, 5G-NSA, 5G-SA…                                    |
| Opérateur mobile               | tel que le modem le donne                             |
| Signal mobile (barres)         | de 0 à 4, comme dans l'interface web                  |
| RSRP (dBm)                     | puissance reçue du signal mobile                      |
| SINR (dB)                      | qualité du signal mobile                              |
| Version du firmware            | version du firmware Cudy                              |

### Appareils du réseau (présence)

Chaque appareil listé par le routeur est proposé dans l'onglet Découverte, avec son nom dans le
routeur. Chacun de ceux que vous ajoutez devient un appareil avec une fonctionnalité, **Présence** :
1 tant que le routeur le liste, 0 une fois qu'il n'a plus été vu pendant le délai de départ. Une
panne du routeur ne rend jamais personne absent : le délai repart quand le routeur répond de
nouveau.

## Widgets

- **Routeur Cudy** : les appareils connectés, leurs débits descendant et montant, Internet, le WAN
  (sur un routeur avec modem), le réseau mobile avec son signal, l'adresse IP publique, la durée en
  ligne et le firmware. Réglages : _Afficher les appareils connectés_, _Afficher les débits des
  appareils_, _Afficher le réseau mobile_, _Afficher IP publique, durée et firmware_.
- **Appareils présents** : les appareils suivis, présents d'abord, avec les noms que vous leur avez
  donnés dans Gladys et depuis quand ils sont absents. Réglage : _Afficher_ tous les appareils ou
  seulement les présents.

## Déclencheurs de scène

- **Un appareil suivi est arrivé** et **Un appareil suivi est parti** : les variables sont
  l'appareil, son nom, son adresse MAC et son adresse IP.
- **Internet coupé** : le lien WAN est coupé, et le lien mobile aussi sur un routeur avec modem.
- **Internet rétabli** : avec la durée de la coupure en minutes.
- **Adresse IP publique changée** : la nouvelle et l'ancienne adresse, pour mettre à jour un DNS ou
  être prévenu.

## Actions de scène

- **Lire le routeur Cudy** : lit le routeur tout de suite et donne aux étapes suivantes le nombre
  d'appareils connectés, Internet (1 ou 0), l'adresse IP publique, l'opérateur mobile et le signal
  en barres. Un routeur illisible arrête la scène avec une erreur, plutôt que de transmettre
  d'anciennes valeurs.

## Actions de configuration

- **Tester la connexion** : se connecte, lit le routeur et affiche ce qu'il a trouvé, ou la raison
  de l'échec.

## Exemples de scènes

- Quand _Un appareil suivi est parti_ et que c'était le dernier téléphone du foyer, éteindre les
  lumières.
- Quand _Internet coupé_, envoyer un message au retour avec _Internet rétabli_ et sa durée.
- Quand _Adresse IP publique changée_, vous envoyer la nouvelle adresse.
- Chaque matin, _Lire le routeur Cudy_ et vous envoyer le signal du routeur 4G.

## Utilisation du réseau

Chaque lecture charge, dans une session gardée d'une lecture à l'autre, la liste des appareils,
l'état du WAN et, sur les routeurs avec modem, l'état du modem : trois ou quatre petites pages de
l'interface web. Le mot de passe n'est envoyé qu'à la connexion (haché et chiffré sur les firmwares
récents). Un mot de passe refusé n'est retenté que 30 minutes plus tard, pour que le routeur ne
bloque pas sa connexion ; enregistrer la configuration ou **Tester la connexion** retente tout de
suite. Rien ne part sur Internet.

## Dépannage

- _Le routeur ne répond pas à cette adresse_ : vérifiez l'adresse dans un navigateur, depuis le
  réseau de Gladys.
- _Pas d'interface web Cudy à cette adresse_ : l'adresse répond, mais pas avec la page de connexion
  Cudy (un autre appareil, ou OpenWrt : voir les prérequis).
- _Identifiant ou mot de passe refusé par le routeur_ : vérifiez-les dans l'interface web.
  L'intégration attend 30 minutes avant de réessayer, sauf si vous enregistrez la configuration.
- Une valeur manque : l'intégration lit les pages en anglais ; un firmware qui nomme un champ
  autrement perd cette valeur. Ouvrez une issue avec le modèle et la version du firmware.

## Limites

- Développée sans le matériel, à partir des pages de vrais routeurs publiées par les intégrations
  Home Assistant `cudy_router` : certains modèles ou firmwares peuvent nommer leurs champs
  autrement.
- Les débits sont la somme des débits de la liste des appareils, pas les débits du WAN.
- Un routeur par intégration. Les satellites mesh sont vus à travers le routeur principal.
- Les SMS, le VPN, les réglages Wi-Fi et le redémarrage ne sont pas couverts : l'intégration est
  en lecture seule à dessein.
