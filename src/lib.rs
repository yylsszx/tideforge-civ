mod brain;
mod campaign;
mod economy;
use brain::Brain;
use brain::Forecast;
use campaign::{Army, Fort};
use std::cell::RefCell;
const WIDTH: usize = 3072;
const HEIGHT: usize = 1920;
const COUNT: usize = 6;
struct Random(u32);
impl Random {
    fn draw(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223);
        (self.0 >> 8) as f32 / 16777216.
    }
}
struct Town {
    x: f32,
    y: f32,
    food: f32,
    wall: f32,
    mode: usize,
    order: usize,
    brain: Brain,
    fort: Fort,
    armies: [Army; 3],
    science: f32,
    trade: f32,
    forecast: Forecast,
    intake: f32,
}
struct Person {
    x: f32,
    y: f32,
    nation: usize,
    hp: f32,
    soldier: bool,
    group: usize,
    skill: [f32; 3],
    task: usize,
    yield_sum: f32,
}
struct World {
    rng: Random,
    time: u32,
    tiles: Vec<u8>,
    towns: Vec<Town>,
    people: Vec<Person>,
    frame: Vec<f32>,
    trust: [[f32; COUNT]; COUNT],
    forecast: Forecast,
    slots: Vec<usize>,
    occupied: Vec<usize>,
    fields: Vec<f32>,
}
impl World {
    fn new(seed: u32) -> Self {
        let mut rng = Random(seed);
        let mut tiles = vec![0; WIDTH * HEIGHT];
        let mut elevation = vec![0.; tiles.len()];
        for scale in [128, 64, 32, 16, 8, 4, 2] {
            let stride = WIDTH / scale + 2;
            let knots: Vec<_> = (0..stride * (HEIGHT / scale + 2))
                .map(|_| rng.draw() - 0.5)
                .collect();
            for (index, value) in elevation.iter_mut().enumerate() {
                let (col, row) = (index % WIDTH, index / WIDTH);
                let base = row / scale * stride + col / scale;
                let fx = (col % scale) as f32 / scale as f32;
                let fy = (row % scale) as f32 / scale as f32;
                let mix = |start: usize| knots[start] * (1. - fx) + knots[start + 1] * fx;
                *value += ((1. - fy) * mix(base) + fy * mix(base + stride)) * (scale as f32).sqrt();
            }
        }
        for (tile, height) in tiles.iter_mut().zip(elevation) {
            *tile = (115. + height * 15.).clamp(0., 255.) as u8;
        }
        let mut towns = Vec::new();
        let mut people = Vec::new();
        for nation in 0..COUNT {
            let mut x = 0.;
            let mut y = 0.;
            for _ in 0..100 {
                x = 240. + (nation % 3) as f32 * 1024. + rng.draw() * 544.;
                y = 210. + (nation / 3) as f32 * 960. + rng.draw() * 540.;
                if (110..175).contains(&tiles[y as usize * WIDTH + x as usize]) {
                    break;
                }
            }
            for row in y as usize - 12..=y as usize + 12 {
                for col in x as usize - 12..=x as usize + 12 {
                    let tile = &mut tiles[row * WIDTH + col];
                    *tile = (*tile).max(130);
                }
            }
            towns.push(Town {
                x,
                y,
                food: 150.,
                wall: 100.,
                mode: 1,
                order: 0,
                brain: Brain::new(&mut || rng.draw()),
                fort: Fort::default(),
                armies: std::array::from_fn(|_| Army::default()),
                science: 0.,
                trade: 0.,
                forecast: Forecast::default(),
                intake: 0.,
            });
            for index in 0..120 {
                people.push(Person {
                    x: x + rng.draw() * 26. - 13.,
                    y: y + rng.draw() * 26. - 13.,
                    nation,
                    hp: 10.,
                    soldier: index % 3 == 0,
                    group: index / 3 % 3,
                    skill: [0.; 3],
                    task: index % 3,
                    yield_sum: 0.,
                });
            }
        }
        Self {
            rng,
            time: 0,
            tiles,
            towns,
            people,
            frame: Vec::new(),
            trust: [[0.; COUNT]; COUNT],
            forecast: Forecast::default(),
            slots: vec![usize::MAX; WIDTH / 4 * (HEIGHT / 4)],
            occupied: Vec::new(),
            fields: vec![1.; WIDTH / 16 * (HEIGHT / 16)],
        }
    }
    fn tick(&mut self) {
        self.time += 1;
        let mut population = [0usize; COUNT];
        for person in &self.people {
            population[person.nation] += 1;
        }
        if self.time % 60 == 1 {
            self.settle(&mut population);
            self.market(&population);
        }
        for (index, town) in self.towns.iter_mut().enumerate() {
            if town.wall <= 0. {
                continue;
            }
            let size = population[index] as f32;
            if self.time % 60 == 1 {
                let state = [
                    town.food / 500.,
                    town.wall / 200.,
                    size / 240.,
                    town.forecast.output,
                    town.science / 100.,
                    town.fort.gate / 60.,
                    town.fort.towers / 60.,
                    self.forecast.output,
                    1.,
                ];
                let score =
                    state[0] + state[1] + size / 60. + town.science / 25. + state[5] + state[6];
                town.order = match town.mode {
                    0 => {
                        if town.food < 100. {
                            0
                        } else if town.wall < 80. {
                            1
                        } else {
                            2
                        }
                    }
                    1 => town.brain.decide(state, score, self.rng.draw()),
                    _ => town.order,
                };
                if town.food > 120. && size > 0. && size < 240. {
                    town.food -= 12.;
                    self.people.push(Person {
                        x: town.x,
                        y: town.y,
                        nation: index,
                        hp: 10.,
                        soldier: self.rng.draw() < 0.4,
                        group: (self.rng.draw() * 3.) as usize,
                        skill: [0.; 3],
                        task: 0,
                        yield_sum: 0.,
                    });
                }
            }
            town.food = (town.food - size * 0.0055).max(0.);
            if town.order == 1 && town.food > 1. {
                town.wall = (town.wall + 0.08).min(200.);
                town.fort.repair();
                town.food -= 0.15;
            }
        }
        self.mobilize();
        let mut damage = [0.; COUNT];
        for slot in self.occupied.drain(..) {
            self.slots[slot] = usize::MAX;
        }
        for index in 0..self.people.len() {
            let (prior, rest) = self.people.split_at_mut(index);
            let person = &mut rest[0];
            let home = &mut self.towns[person.nation];
            if home.wall <= 0. {
                person.hp = 0.;
                continue;
            }
            if home.food <= 0. {
                person.hp -= 0.006;
            }
            let mut destination = (home.x, home.y);
            let mut pace = 1.;
            let tile = self.tiles[person.y as usize * WIDTH + person.x as usize];
            if !person.soldier {
                let field = &mut self.fields
                    [person.y as usize / 16 * (WIDTH / 16) + person.x as usize / 16];
                person.harvest(home, field, tile, self.time, &mut self.rng);
            } else {
                let army = &home.armies[person.group];
                if let Some(enemy) = army.target {
                    let supply = army.supply;
                    pace = [1., 0.8, 1.25][army.tactic];
                    let tech = home.science;
                    let city = &self.towns[enemy];
                    destination = (city.x, city.y);
                    if (person.x - city.x).abs() + (person.y - city.y).abs() < 18. {
                        damage[enemy] += (0.009 + tech * 0.00015) * (0.5 + supply / 100.) * pace;
                        person.hp -= 0.002 + city.fort.towers * 0.00006;
                    }
                } else if (person.x - home.x).abs() + (person.y - home.y).abs() < 20. {
                    person.hp = (person.hp + 0.02).min(10.);
                }
            }
            let speed = pace
                * if person.soldier {
                    if tile < 91 {
                        0.55
                    } else if tile > 200 {
                        0.82
                    } else {
                        1.45
                    }
                } else {
                    0.035
                };
            person.x =
                (person.x + (destination.0 - person.x).signum() * speed + self.rng.draw() * 2.
                    - 1.)
                    .clamp(0., (WIDTH - 1) as f32);
            person.y =
                (person.y + (destination.1 - person.y).signum() * speed + self.rng.draw() * 2.
                    - 1.)
                    .clamp(0., (HEIGHT - 1) as f32);
            let cell = person.y as usize / 4 * (WIDTH / 4) + person.x as usize / 4;
            let slot = &mut self.slots[cell];
            if *slot == usize::MAX {
                self.occupied.push(cell);
            }
            if let Some(other) = prior.get_mut(*slot) {
                if other.nation != person.nation && self.trust[person.nation][other.nation] < 0. {
                    if other.soldier {
                        person.hp -= 0.08;
                    }
                    if person.soldier {
                        other.hp -= 0.08;
                    }
                }
            }
            *slot = index;
        }
        for (town, hit) in self.towns.iter_mut().zip(damage) {
            let breach = town.fort.absorb(hit);
            town.wall = (town.wall - breach).max(0.);
        }
        self.people.retain(|person| person.hp > 0.);
    }
    fn snapshot(&mut self) -> *const f32 {
        self.frame.clear();
        self.frame
            .extend([self.time as f32, self.people.len() as f32]);
        for town in &self.towns {
            self.frame.extend([
                town.x,
                town.y,
                town.food,
                town.wall,
                town.mode as f32,
                town.order as f32,
                town.brain.loss,
                town.brain.updates as f32,
            ]);
        }
        for person in &self.people {
            self.frame.extend([
                person.x,
                person.y,
                person.nation as f32,
                person.soldier as u8 as f32,
            ]);
        }
        for town in &self.towns {
            self.frame.extend([
                town.fort.gate,
                town.fort.towers,
                town.science,
                town.trade,
                town.forecast.output,
                town.forecast.loss,
            ]);
            for army in &town.armies {
                self.frame.extend([
                    army.target.map_or(-1., |id| id as f32),
                    army.supply,
                    army.strength as f32,
                    army.age as f32,
                ]);
            }
        }
        self.frame.extend(self.trust.iter().flatten().copied());
        self.frame
            .extend([self.forecast.output, self.forecast.loss]);
        for town in &self.towns {
            for army in &town.armies {
                self.frame.extend([
                    army.tactic as f32,
                    army.policy
                        .as_ref()
                        .map_or(0., |policy| policy.updates as f32),
                ]);
            }
        }
        self.frame.as_ptr()
    }
}
thread_local! {static WORLD:RefCell<Option<World>>=const{RefCell::new(None)};}
#[no_mangle]
pub extern "C" fn init(seed: u32) -> *const u8 {
    WORLD.with_borrow_mut(|world| world.insert(World::new(seed)).tiles.as_ptr())
}
#[no_mangle]
pub extern "C" fn step(count: u32) -> *const f32 {
    WORLD.with_borrow_mut(|slot| {
        let world = slot.as_mut().unwrap();
        for _ in 0..count.min(100) {
            world.tick();
        }
        world.snapshot()
    })
}
#[no_mangle]
pub extern "C" fn control(index: usize, mode: usize, order: usize) {
    WORLD.with_borrow_mut(|slot| {
        if let Some(town) = slot.as_mut().and_then(|world| world.towns.get_mut(index)) {
            town.mode = mode.min(2);
            town.order = order.min(2);
            town.brain.reset_trace();
            for army in &mut town.armies {
                if let Some(policy) = &mut army.policy {
                    policy.reset_trace();
                }
            }
        }
    })
}
#[test]
fn replay() {
    let mut first = World::new(7);
    let mut second = World::new(7);
    for _ in 0..720 {
        first.tick();
        second.tick();
    }
    first.snapshot();
    second.snapshot();
    assert_eq!(first.frame, second.frame);
    assert!(first
        .towns
        .iter()
        .any(|town| town.brain.updates > 5 && town.brain.loss > 0.));
}
