use super::{Brain, World, COUNT};

#[derive(Default)]
pub struct Army {
    pub target: Option<usize>,
    pub supply: f32,
    pub strength: u32,
    pub age: u32,
    returning: u32,
    pub tactic: usize,
    pub policy: Option<Brain>,
}

pub struct Fort {
    pub gate: f32,
    pub towers: f32,
}
impl Default for Fort {
    fn default() -> Self {
        Self {
            gate: 60.,
            towers: 60.,
        }
    }
}
impl Fort {
    pub fn repair(&mut self) {
        self.gate = (self.gate + 0.04).min(60.);
        self.towers = (self.towers + 0.02).min(60.);
    }
    pub fn absorb(&mut self, hit: f32) -> f32 {
        let gate = hit.min(self.gate);
        self.gate -= gate;
        let towers = (hit - gate).min(self.towers);
        self.towers -= towers;
        hit - gate - towers
    }
}
impl World {
    pub fn mobilize(&mut self) {
        let mut forces = [[0u32; 3]; COUNT];
        let mut distance = [[0f32; 3]; COUNT];
        for person in self.people.iter().filter(|person| person.soldier) {
            forces[person.nation][person.group] += 1;
            let home = &self.towns[person.nation];
            distance[person.nation][person.group] +=
                (person.x - home.x).abs() + (person.y - home.y).abs();
        }
        let cities: [_; COUNT] = std::array::from_fn(|index| {
            let city = &self.towns[index];
            (city.x, city.y, city.wall)
        });
        for (index, home) in self.towns.iter_mut().enumerate() {
            for (group, army) in home.armies.iter_mut().enumerate() {
                army.strength = forces[index][group];
                let range = distance[index][group] / army.strength.max(1) as f32;
                if let Some(target) = army.target {
                    army.age += 1;
                    if home.mode == 1 && army.age % 60 == 1 {
                        let enemy = cities[target];
                        let distance = (enemy.0 - home.x).hypot(enemy.1 - home.y);
                        let progress = (range / (distance * 1.3).max(1.)).min(1.);
                        let state = [
                            army.supply / 100.,
                            army.strength as f32 / 40.,
                            progress,
                            enemy.2 / 200.,
                            home.food / 500.,
                            home.wall / 200.,
                            home.science / 100.,
                            home.forecast.output,
                            1.,
                        ];
                        let score = progress + state[0] * 0.35 + state[1] * 2. - state[3];
                        let policy = army
                            .policy
                            .get_or_insert_with(|| Brain::new(&mut || self.rng.draw()));
                        army.tactic = policy.decide(state, score, self.rng.draw());
                    } else if home.mode != 1 {
                        army.tactic = 0;
                    }
                    let cost = (0.025 + range * 0.000018 + army.strength as f32 * 0.00025)
                        * [1., 0.72, 1.32][army.tactic];
                    army.supply = (army.supply - cost).max(0.);
                    if home.food > 150. && range < 1300. {
                        home.food -= 0.025;
                        army.supply = (army.supply + 0.024).min(100.);
                    }
                    if cities[target].2 <= 0.
                        || home.wall <= 0.
                        || army.supply <= 0.
                        || army.strength == 0
                        || home.food < 12.
                    {
                        army.target = None;
                        army.returning = 180;
                        army.age = 0;
                        army.tactic = 0;
                        if let Some(policy) = &mut army.policy {
                            policy.reset_trace();
                        }
                    } else {
                        self.trust[index][target] = -1.;
                        self.trust[target][index] = -1.;
                    }
                    continue;
                }
                army.returning = army.returning.saturating_sub(1);
                if range > 40. || army.strength == 0 || home.wall <= 0. {
                    continue;
                }
                let ration = (home.food - 55.).clamp(0., 0.5).min(100. - army.supply);
                army.supply += ration;
                home.food -= ration * 0.25;
                if home.order != 2 || army.returning != 0 || army.supply < 88. || home.food < 75. {
                    continue;
                }
                let mut candidates: Vec<_> = cities
                    .iter()
                    .enumerate()
                    .filter(|(other, city)| {
                        *other != index && city.2 > 0. && self.trust[index][*other] < 0.65
                    })
                    .collect();
                candidates.sort_by_key(|(other, city)| {
                    ((city.0 - home.x).hypot(city.1 - home.y)
                        + city.2 * 2.
                        + self.trust[index][*other] * 500.) as i32
                });
                if !candidates.is_empty() {
                    let target = candidates[(group / 2) % candidates.len()].0;
                    army.target = Some(target);
                    self.trust[index][target] = -1.;
                    self.trust[target][index] = -1.;
                }
            }
        }
    }
}

#[test]
fn siege_preserves_damage_and_overflow() {
    let mut fort = Fort::default();
    assert_eq!(fort.absorb(50.), 0.);
    assert_eq!(fort.gate, 10.);
    assert_eq!(fort.absorb(75.), 5.);
    assert_eq!(fort.towers, 0.);
}

#[test]
fn separate_fronts_and_retreat() {
    let mut world = World::new(9);
    let home = &mut world.towns[0];
    home.order = 2;
    for army in &mut home.armies {
        army.supply = 100.;
    }
    world.mobilize();
    assert_ne!(
        world.towns[0].armies[0].target,
        world.towns[0].armies[2].target
    );
    world.towns[0].food = 0.;
    world.mobilize();
    assert!(world.towns[0]
        .armies
        .iter()
        .all(|army| army.target.is_none()));
}
