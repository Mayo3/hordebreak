# Research: why crowd-shooter / math-gate games are so popular

Working title of our game: **Hordebreak** (placeholder, change any time).
Date: 2026-11-27.

## 1. The numbers

Mob Control (Voodoo, internal Mambo Studio, released April 2021), AppMagic data via Udonis:

| | |
|---|---|
| Lifetime downloads | ~302 M |
| Lifetime revenue | ~$77.5 M (Voodoo itself quoted a $200 M+ *annual run-rate* in mid-2024, which includes ad revenue the trackers miss) |
| Downloads by year | 2021 16.5 M · 2022 26.2 M · 2023 66.1 M · 2024 78.5 M · 2025 81.6 M |
| Revenue by year | 2021 $0.2 M · 2022 $3.2 M · 2023 $20.1 M · 2024 $24.4 M · 2025 $22.0 M |
| MAU | 20–26 M, record high in April 2026, five years after launch |
| Retention | D1 36.1 % · D7 13.9 % · D30 4.7 % · D90 2.1 % |
| Session | ~14 min, ~2.8 sessions a day |
| Money | roughly half ads, half IAP. The Season Pass is the largest IAP product (~20 % of IAP). Not whale-driven: many mid-priced offers |
| Geography | India brings the most installs (~23 %), the US the most money (~58 % of lifetime revenue) |

The math-gate runners (Count Masters, Real War / Math Army runners and dozens of clones) are the same idea with the runner on rails: pick a gate (`x2`, `+20`, `-10`), the crowd grows or shrinks, and the crowd fights an enemy crowd at the end.

The trackers disagree on details, so treat the figures as rough. The direction is clear, though: this genre lasts years, not weeks, once there is a meta layer behind it.

## 2. Why they work (design reasons)

1. **Instant readability.** The first frame tells you everything: blue crowd, red crowd, a gate that says `x3`. There is nothing to learn and no text to read. That's why the ads convert.
2. **Number-goes-up spectacle.** A handful of units turns into hundreds within seconds. Exponential growth on screen is pleasant to watch, and it is the hook in every ad.
3. **One-finger control with real decisions.** Mob Control: drag to aim the cannon, hold to fire. Runners: steer left or right. Each gate is a small decision (the `x2` on the far side, or the safe `+10` right in front of you?), and the result shows up immediately.
4. **Short, complete rounds.** A level takes 30–90 seconds. Losing costs little, so "one more" is easy.
5. **Juice.** Crowds pop, gates flash, the base shakes and crumbles, and the reward chest bursts open. The feedback is out of all proportion to the input, and that's on purpose.
6. **Fail and struggle hooks in ads.** "Can you beat this level?" creatives show a player making the wrong choice. Viewers think they would do better.
7. **A meta that turns a hyper-casual game into a hybrid-casual one.** Mob Control added card and champion collection, base building, PvP, a monthly Season Pass and live-ops seasons (for example a Transformers crossover that lifted IAP ~10 %). The core loop gets players in; the meta keeps them for years. That's why revenue rose from 2023 on even though downloads had already peaked.
8. **A creative factory.** Hundreds of new video ads per week on Meta, TikTok and ad networks, still bringing in 6–8 M users a month.

## 3. What the genre does badly (our opening)

- **Shallow runs.** After a few dozen levels, every level plays the same. Gates are the only decision, and the best choice is usually obvious.
- **Progress comes from grinding, not skill.** Your army gets bigger because you levelled up cards, not because you made clever choices.
- **No build identity.** Every run feels the same, and there's no "this run I went fire".
- **Fake difficulty.** Losing usually means you're under-levelled. The genre almost never makes you feel outplayed.

## 4. What roguelikes like The Binding of Isaac add

- **Random items each run** mean every run plays differently ("unique and extreme combinations").
- **Items that hook into each other.** One item changes how another one behaves, not just its numbers. Double shot + homing + giant shot = giant homing double shots.
- **Set bonuses (transformations).** Collect 3 items of a theme and you transform. This gives players a goal ("I need one more Fire item") that shapes every choice.
- **Real failure.** A bad run dies. The player then learns the item pool and wins with knowledge, not levels.
- **Discovery.** A codex of seen items, plus "what happens if I combine these?", keeps players experimenting for hundreds of hours.

## 5. Conclusions for our game

- Keep the **readable core**: one finger, a cannon, gates that multiply, and a fort to break. That's what sells and what feels good in the first 5 seconds.
- **Make the run the product.** A run is a sequence of stages with persistent core HP and an item draft after every stage, so choices matter across the whole run.
- **Items change the rules of the gates and the units**, not just stats. That's the twist none of the competitors have: synergies that grow out of the multiplication mechanic itself.
- **Difficulty that kills.** Healing is scarce, enemy pressure rises each stage, and elites and bosses check whether your build works. A run without a working build should die around stage 6–8.
- **The meta comes later:** item unlocks, a codex, characters with starting items, daily seeded runs and a season pass. That's the hybrid-casual layer the research says keeps players, but the prototype must first prove that the run itself is fun.
- **Look:** modern, bright, chunky and rounded, in the genre's style but with our **own** palette, unit design and UI. We take the feel, not the assets.

## Sources

- [Udonis: Mob Control stats (AppMagic data)](https://www.blog.udonis.co/mobile-marketing/mobile-games/mob-control)
- [Voodoo: Inside Mob Control's $200M+ rise](https://voodoo.io/news/inside-voodoo-s-hit-the-story-of-mob-control-s-200m-rise)
- [maf.ad: Mob Control analysis, hybrid-casual](https://maf.ad/en/blog/mob-control-analysis-hybrid-casual/)
- [App Store: Count Masters](https://apps.apple.com/us/app/count-masters-crowd-runner-3d/id1568245971)
- [Giant Bomb: The Binding of Isaac](https://giantbomb.com/wiki/Games/The_Binding_of_Isaac)
- [Unity forum: Binding of Isaac type synergies](https://discussions.unity.com/t/binding-of-isaac-type-synergies/603786)
- [TV Tropes: Developer's Foresight, The Binding of Isaac](https://tvtropes.org/pmwiki/pmwiki.php/DevelopersForesight/TheBindingOfIsaac)
- [Game Developer: Unbound, an analysis of The Binding of Isaac](https://gamedeveloper.com/design/unbound-an-analysis-of-the-binding-of-isaac)
- [Adjust / InMobi: retention benchmarks](https://www.inmobi.com/blog/the-making-of-an-evergreen-title-subway-surfers)
