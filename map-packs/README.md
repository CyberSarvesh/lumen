# Map packs

A map pack is a set of ideas and the links between them, in one file. Anyone with Lumen can open it, choose what to keep, and learn from it. Every idea starts dark: a pack says what there is to understand, not what you know.

The packs in this folder come with the app, under **Settings → Your data → Map packs → Add a pack**. To use one from anywhere else, download the file and open it there.

## Make one without writing code

You need the desktop app.

1. Build the map in Lumen: with the tutor, from a syllabus or PDF, or from your notes.
2. Open **Settings → Your data → Map packs** and press **Make a pack**.
3. Tick the ideas that belong, read what each one says, and give the pack a title.
4. Press **Save the file**. It goes to a **Lumen** folder in your Documents.

The file holds the ideas you ticked, their descriptions, the links between them, the title, and your name if you typed one. It never holds your scores, answers, mix-ups or notes. One thing to check: an idea made from a note may begin with a line of that note, so read the descriptions before you share.

## Share it with everyone

1. [Open an issue](https://github.com/CyberSarvesh/lumen/issues/new) saying what the pack covers and who it is for, so two people don't make the same one.
2. Open your file in a text editor such as Notepad, and copy everything in it.
3. Open a [new file page](https://github.com/CyberSarvesh/lumen/new/main/map-packs). If GitHub asks to make your own copy of the project (a fork), say yes.
4. Name the file as Lumen did, such as `mechanics.lumen.json`, paste, and propose the change. GitHub then offers to open a pull request.

If that is a lot, paste the contents of the file into the issue instead and say so. Someone will add it for you.

Packs shared here are published under the project's [MIT license](../LICENSE). You keep your copyright, and we ask you to agree to a short [contributor agreement](../CLA.md) first.

### What makes a good pack

- **It is true.** A wrong fact, or a wrong "you need this before that", is a bug.
- **Your own words.** Don't copy from a textbook, a website or an exam board's syllabus.
- **Descriptions a learner can read.** One or two plain sentences for every idea, and a line on who the pack is for. A pack shared here needs both. If people often get the idea wrong, say what it is not.
- **"Rests on" means needed.** Use it only when the first idea is truly needed to understand the second. It decides where the tutor starts.
- **One course or topic, about 10 to 60 ideas.** Every link is to an idea in the same pack.

A test opens every file in this folder and names anything that doesn't fit, so you will see it on your pull request.

## The file

It is plain JSON, and its name ends in `.lumen.json`. You can write one by hand.

```json
{
  "lumen_pack": 1,
  "title": "Mechanics",
  "by": "Your name, or leave this line out",
  "about": "Who it is for and what it covers.",
  "ideas": [
    {
      "name": "Velocity",
      "subject": "physics",
      "about": "How fast displacement changes, with its direction. Speed is only its size."
    },
    {
      "name": "Acceleration",
      "subject": "physics",
      "about": "How fast velocity changes. Turning at a steady speed is an acceleration too.",
      "rests_on": ["Velocity"]
    }
  ]
}
```

| In an idea | What it is |
|---|---|
| `name` | up to 80 characters, once per pack |
| `subject` | `maths`, `physics`, `chemistry`, `biology` or `ai` |
| `about` | up to 300 characters |
| `rests_on` | names of the ideas to understand first |
| `part_of`, `applies_to`, `related_to`, `contrasts_with` | names of ideas it links to in other ways |

All the links are optional. A pack holds up to 300 ideas.

When someone opens a pack, an idea with the same name as one already on their map is matched to it and left as it is. Nothing they have learned changes.
