# ACE stats copy

This branch holds a daily copy of the RIOT API's answers (riot.aceclan.lol), uploaded by the clan PC
(G:\AceClan\tools\stats_copy.py). When the PC is off, aceclan.lol's pages read it back through
shared/copy.js. Each upload replaces the whole branch with one commit, so it never grows.

- index.json: `at` (unix seconds) and `paths` (API path -> file)
- d/*.json: one answer each
