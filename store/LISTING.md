# The Store page

## Description

Before you start: being taught whatever you ask about, and turning a PDF into ideas, need an AI model. It can be a free one on your own computer, with Ollama or LM Studio, or a hosted one with a key from a provider you choose. An AI app you already have can teach you too. The map, the starting questions, six ready-made lessons, review, the built-in instruments, plugins, map packs and Study together need no model, and there is a sample map to explore.

Lumen is an AI tutor that remembers how your understanding is connected. Every idea you learn is a star, and it shines as brightly as you understand it. Lines show what rests on what, so Lumen can find the older idea that is really holding you back.

WHAT YOU CAN DO
• See everything you know as a night sky across maths, physics, chemistry, biology and AI
• Find your starting sky: up to 8 quick questions light the ideas you already have
• Take eleven ready-made lessons that need no AI model, each on something people often get wrong
• Learn with instruments you can play with: a function plotter, a neural network you train yourself, waves, chance, reaction kinetics, natural selection and more
• Answer checks that ask how sure you are and why, and watch ideas light up
• Review ideas before they fade
• Start from a syllabus, a PDF or your own Markdown notes
• Compare maps with a friend by swapping a small file, and see what you could teach each other
• Open map packs other people made, or share your own
• Add plugins: small games and tools other people made, which run sealed off from your notes, your keys and the internet

YOURS
There is no account, no server, no ads and no tracking. Your map and notes stay on your computer. When you use a hosted model, your messages and the parts of your map and notes a lesson needs go to that provider.

GOOD TO KNOW
The tutor's replies are written live by an AI model and can be wrong. Every reply has a "Report this reply" link. 

Lumen is free and open source under the MIT license.

## Short description

An AI tutor that shows what you know as a night sky, finds the idea that is holding you back, and lights it up as you learn. Free and open source, with no account and no tracking.

## What's new

The first version in the Microsoft Store.

## Search terms (seven at most)

ai tutor · study · knowledge map · maths · physics · chemistry · biology

## Category

Education

## Why it needs `runFullTrust`

Lumen is a Win32 desktop app built with Tauri (Rust and WebView2). It needs full trust to run as a desktop app, to keep the learner's map and Markdown notes in a folder they can open and back up, to read a notes folder or PDF they choose, to keep API keys in Windows Credential Manager, and to talk to a model server on the same computer such as Ollama. It doesn't ask for administrator rights.

## Notes for certification

No account or key is needed to test Lumen.

1. On the first screen choose "Just look around". This opens the map of Maya, a made-up learner with 100 ideas, at the idea she has wrong.
2. Select any star to see what it rests on. Drag to move, scroll to zoom.
3. On the map choose the plus button, then a ready-made lesson, such as "Slope, not height". It needs no AI model.
4. Press Ctrl+K and type "Review what's fading" to review ideas and see them brighten. This needs no AI model.
5. Settings, Plugins, Add a plugin, Constellations: a game made from the map. Plugins are single files the user picks. They run in a sandboxed frame with no network and no access to the app's commands, files or keys, and they only add games and tools like the ones described on this page. Nothing is downloaded by the app.
6. Settings, Your data: map packs and Study together, both offline.

AI lessons use a model the user supplies. To test them without paying for anything, install Ollama, download a model that supports tools, and choose Ollama in Settings, Tutor. Each AI reply has a "Report this reply" link that opens a filled-in report to the developer.
