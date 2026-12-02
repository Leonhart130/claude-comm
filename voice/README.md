# La voix : parler à un agent avec le casque

Tu parles dans le micro du casque, la phrase est tapée dans la fenêtre de l'agent, et sa réponse est lue dans le casque.
Tout reste sur le PC pour la voix (Whisper et Piper tournent ici). Ce que l'agent reçoit part chez Anthropic, comme tout ce
que tu lui tapes.

## Mettre un agent sur la voix (une fois par agent)

```sh
node voice/install.mjs <dossier-de-l-agent> --name Chef --follow-ms 20000
```

- `--name` : le nom que tu dis avant chaque phrase.
- `--follow-ms 20000` : après une réponse lue, tu as 20 secondes pour enchaîner sans redire le nom.
- `--lockdown` (pas ce soir, c'est à toi de décider) : l'agent ne pourrait plus que parler, chercher sur le web et lire son
  dossier ; tout le reste serait refusé sans question. **Au démarrage suivant, Claude Code affiche alors une question de
  confiance (« This folder pre-approves 3 tool permissions ») dont le choix par défaut est « No, continue without these
  permissions ».** Tant que tu n'y as pas répondu au PC, ses crochets ne tournent pas : la voix ne le trouve pas.

Puis, dans la fenêtre de l'agent : `/exit`, puis `claude --continue` (pour qu'il charge ses crochets).

Pour Work plus tard : `node voice/install.mjs <dossier-de-work> --name Work`. Une seule écoute sert tous les agents.
Vérifier : `node voice/install.mjs <dossier> --check`. Retirer : `node voice/install.mjs <dossier> --remove` (le fichier
de réglages redevient celui d'avant).

## Installer l'écoute (une fois)

Branche le casque : il doit être la sortie et le micro par défaut. Puis :

```sh
voice/voix install
```

L'écoute retient le casque **par son nom**. Si le casque décroche, elle ne parle jamais dans les haut-parleurs du PC.

## Démarrer, arrêter

```sh
voice/voix start     # « J'écoute. » dans le casque après 5 à 10 secondes
voice/voix stop      # « J'arrête d'écouter. » (même au milieu d'une lecture : elle est coupée pour le dire)
voice/voix status
```

### Le bouton qui coupe le micro du casque

Ce qu'il fait au signal n'est **pas mesuré** avec ce casque : il y a quatre cas possibles, et tu entendras l'un d'eux. Aucun
n'est vérifié.

| ce que fait le bouton (NON MESURÉ) | ce que tu entends |
| --- | --- |
| le micro envoie du silence | rien. La reconnaissance n'entend que du silence : c'est l'interrupteur sûr, rien n'arrive au chef |
| le micro n'envoie plus rien, l'enregistreur reste ouvert | environ 3 secondes après l'appui : deux bips qui descendent et « Le micro ne répond plus. », une fois. L'écoute relance l'enregistreur toutes les 3 secondes tant que c'est coupé. En rallumant : rien n'est dit (l'alarme revient au prochain appui). Appuyé pendant une lecture : l'alarme passe juste après le morceau lu |
| le micro n'envoie plus rien, l'enregistreur s'arrête | comme le cas d'avant ; l'enregistreur est relancé environ une fois par seconde tant que c'est coupé |
| le casque disparaît du PC (comme débranché) | rien pendant la coupure, et tes phrases attendent. En rallumant : « Le casque a été coupé. Ce qui a été dit pendant est perdu. », puis ce que tu as manqué |

Dans les quatre cas, d'après le code (pas mesuré non plus), rien de ce que tu dis micro coupé n'arrive au chef.

## Parler

- **« Chef, combien de temps pour cuire les pâtes ? »** : la phrase part au chef. « Euh, Chef… » marche aussi.
- **Sans le nom**, la phrase ne part que dans les 20 secondes après une réponse lue, et deux fois de suite au plus.
  Ensuite, redis le nom. Une phrase dite loin du micro (la télé, quelqu'un d'autre) ne part pas.
- **« Chef. »** tout seul : il répond « Oui ? », et ta phrase suivante part au chef, si elle est dite près du micro.
  Sinon, il dit « Je n'ai pas compris. » : redis « Chef. ».
- **Une deuxième phrase pendant qu'il travaille** attend (un bip grave) : sa réponse à la première, puis la fin de sa
  lecture, puis elle part. Les deux réponses sont lues entières, dans l'ordre. Une troisième phrase avant que la deuxième
  parte la remplace (« Phrase remplacée. »).
- **Une longue réponse** est lue par morceaux. Après « Je continue ? », dis « oui » ou « la suite », ou « non », près du micro.
  Sans réponse pendant 20 secondes, la lecture s'arrête là. Ton « oui » va toujours à la lecture, jamais au chef.
  Mais seulement après « Je continue ? » : un « Chef, stop. » ou un « Chef, vas-y. » dit avant (pendant qu'il travaillait)
  ne touche pas la lecture. C'est une phrase pour le chef, tapée après la lecture.
- **« Work, … »** ne part jamais au chef. Une phrase qui ne commence pas par un nom est jetée.
- Le chef commence sa réponse par ce qu'il a compris (« Pour les pâtes : … ») : c'est ta seule vérification loin de
  l'écran. S'il a mal compris, redis la phrase.

## Les sons

| son | ce qu'il veut dire |
| --- | --- |
| un bip aigu | ta phrase est entendue et part à l'agent |
| deux bips qui montent | elle est tapée dans sa fenêtre, et elle est dans sa conversation |
| un bip grave | l'agent est occupé : ta phrase attend (une minute au plus) |
| deux bips qui descendent, puis une phrase | quelque chose ne va pas, et la phrase dit quoi |
| un bip court | « non » à « Je continue ? » : la lecture s'arrête |

## Les phrases de panne

- « Chef est occupé, ta phrase n'est pas partie. » : il travaillait encore après une minute.
- « Il y a du texte dans la fenêtre de Chef, ta phrase n'est pas partie. » : quelqu'un a commencé à taper dans sa fenêtre.
- « Une question est ouverte dans la fenêtre de Chef… » ou « Chef attend une réponse à l'écran. » : il faut aller au PC.
- « Chef : limite d'usage atteinte. » ou « Chef : erreur de l'API. »
- « Chef n'est pas là… » : sa session ne tourne pas, ou n'a pas redémarré depuis l'installation.
- « Chef a deux fenêtres ouvertes… » : ferme-en une.
- « Phrase trop longue, elle n'est pas partie. » : plus de 800 caractères.
- « Phrase impossible à taper, elle n'est pas partie. » : la reconnaissance a écrit un caractère qu'on ne tape pas dans une
  fenêtre (un retour à la ligne, une touche de contrôle). Redis-la.
- « Phrase remplacée. » : une nouvelle phrase a pris la place de celle qui attendait.
- « Je ne vois pas ta phrase chez Chef, sa réponse ne sera pas lue. » : elle a quitté la case de saisie mais n'est pas
  arrivée dans sa conversation comme une question à part (il venait sans doute de commencer un travail). Regarde l'écran.
- « Je ne trouve pas la fenêtre de Chef, ta phrase n'est pas partie. » : sa session ne tourne plus dans la fenêtre où elle
  a démarré. Rien n'est tapé ailleurs.
- « Chef a fini sans répondre à ta phrase. » : son tour s'est arrêté sans réponse à ta phrase (Échap au PC, une permission
  refusée, une question tapée au PC en même temps, ou `/clear`). Ta phrase suivante, s'il y en a une, part juste après.
- « Chef n'est plus là, sa réponse ne sera pas lue. » : sa session s'est arrêtée pendant que tu attendais sa réponse.
- « Chef n'a pas répondu. » : toujours rien au bout d'un quart d'heure.
- « Le micro ne répond plus. » : le micro du casque n'envoie plus rien. L'écoute le relance toute seule (une fois par
  seconde au plus) ; si ça dure, débranche et rebranche le casque. Le bouton qui coupe le micro peut aussi la faire dire :
  voir « Le bouton qui coupe le micro du casque » plus haut.
- Deux bips qui descendent, sans phrase : la voix de synthèse ne marche plus. Regarde l'écran, puis relance l'écoute
  (`voice/voix stop`, `voice/voix start`).
- « Je n'ai pas compris. » : la reconnaissance a échoué sur cette phrase.
- « Le casque a été coupé. Ce qui a été dit pendant est perdu. » : le casque est revenu après une coupure. Pendant la
  coupure, rien n'est tapé au chef ; au retour, l'écoute dit aussi ce que tu as manqué : « La lecture en cours a été
  coupée. », « Une réponse de Chef n'a pas été lue. », et chaque phrase que personne n'a entendue (celle qui était en train
  d'être dite comprise). Si le casque recoupe avant que tu aies tout entendu, ce qui manque est redit au retour suivant,
  une seule fois. Une phrase qui attendait part au retour ; si la coupure a duré plus d'une minute : « Le casque était
  coupé, ta phrase pour Chef n'est pas partie. »
- « La reconnaissance vocale s'est arrêtée. Elle redémarre si elle peut. » : l'écoute est tombée et redémarre seule
  (3 secondes plus tard). « J'écoute. » dit qu'elle est revenue. Si ça ne revient pas, relance-la au PC (`voice/voix start`).

## Ce qui n'est jamais écrit

Ce que le micro entend et qui ne part à personne est jeté sur-le-champ : aucun fichier, aucun journal. Les journaux de
l'écoute (`journalctl --user -u claude-toolbox-voice`) ne contiennent que des événements et des raisons, jamais un mot.
Une phrase envoyée à un agent est dans sa conversation, comme ce que tu lui tapes.

## Ce que l'écoute ne fait pas encore

Les minuteurs, les commandes de voix (« plus lentement », « voix de Pierre »), couper la parole à l'agent, interrompre un
tour en cours. Rien de cela n'a été essayé avec le vrai micro dans la cuisine : le bruit, l'écho du casque et la portée
sont à vérifier ce soir.
