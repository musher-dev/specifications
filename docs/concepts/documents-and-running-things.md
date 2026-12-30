# Documents and running things

A document says what somebody wants. A running thing is what exists because of it.
Most confusion about these specifications comes from calling both by one name.

## A recipe and the meals made from it

A recipe is written once. Many meals are cooked from it. Correct the recipe, and
the meals already on the table stay as they are.

| Document | What is made from it |
|---|---|
| Component, a part | Usually one running piece of an app. An external one stands for a service that runs elsewhere |
| Blueprint, the plan for an app | A **deployment**: the app, running |
| Computer template | A **computer**: a machine an agent works on |

One blueprint has many deployments, and one computer template makes many computers.
That is why each pair has two words: "delete the computer" and "delete the computer
template" are very different requests.

```mermaid
flowchart LR
    B[Blueprint] -- deployed for a customer --> D1[Deployment]
    B -- deployed for another --> D2[Deployment]
    T[Computer template] -- builds --> C1[Computer]
    T -- builds --> C2[Computer]
```

## A record about one thing

Other documents describe a single thing that exists whether or not anything runs:

| Document | Describes |
|---|---|
| Agent | One agent |
| Desk | One area of work |
| Model | One AI model |

These are like a staff record. There is one for each subject, and editing it does
change what is said about that subject. Here one word for both is clear enough:
"the agent" is the agent, and "the agent document" is the file.

Two more are never run. A **listing** presents something in the catalog, and a
**project config** marks a directory as a Musher project.

## What a document leaves out

A document holds what an author decides. Whatever happens because of it is recorded
by the platform that runs it. Three questions sort most facts:

- **Would it be the same for everyone who uses this file?** Then it can be in the
  document.
- **Is it true of one running copy?** Then it is the platform's: an address, a
  status, which revision runs.
- **Is it secret?** Then it is in neither. A document names the credential it
  needs, and never holds its value.

## Which way the names point

A document that many people use never names one person's thing, and names never
point both ways:

- An agent names the blueprint it asks to run on. A blueprint names no agent,
  because many organizations deploy the same one.
- An agent keeps its identity when its model, its computer or the program that
  drives it is swapped.
- A desk names no agent. It is the same desk when another agent takes over.

[ADR 0093](../adr/0093-what-a-blueprint-an-agent-and-a-computer-template-each-hold.md)
records why, and what is left for later.

## Computer template, or environment?

If you know Claude's or Factory's agent products, you may be looking for an
*environment*: the saved setup an agent's sessions start from. Here that is a
**computer template**. Today it holds an image or a dev container, the processors it
works on and a suggested size.

In Musher an **environment** is production or staging: the set of values a
deployment reads.

## Starters

A **starter** is a document you copy and fill in. It is an ordinary document with
nothing special about it. A computer template is not one: you do not copy it, you
have computers made from it.
