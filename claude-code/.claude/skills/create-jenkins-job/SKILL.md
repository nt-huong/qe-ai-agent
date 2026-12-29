---
name: create-jenkins-job
description: Create a Jenkins job for a test project. Writes a Jenkinsfile that gets the app and the automation scripts from Git, sets up the private network, installs and runs the scripts, and a guide to set it up. Use when the user types /create-jenkins-job, or asks to create, generate or change a Jenkins job, Jenkinsfile or pipeline for their tests.
argument-hint: "app git link ; @automation project ; wishes such as schedule or tags"
---
You orchestrate; the `huong-jenkins-builder` subagent reads the project, and a script writes the Jenkinsfile. Do not open the project or write a Jenkinsfile yourself.

The user writes in their own words, in any order and language, with @ mentions, paths or links. Talk to the user in the language they use; the files stay in English. Examples: `/create-jenkins-job app https://git.example.com/shop/cart.git ; scripts @shop-e2e`, `/create-jenkins-job run shop-cart every night`

Input: $ARGUMENTS

1. Work out the input.
   | Input | How to recognize it | If it is not there |
   |---|---|---|
   | App, `APP:` | the Git link or folder of the mini-app or service | required, ask |
   | Scripts, `TESTS:` | a mentioned folder with a Playwright config | the open workspace |
   | Example, `EXAMPLE:` | a Jenkinsfile that already works in the company, or `company.json` of another project | none |
   | Wishes, `WISHES:` | job name, branch, environments, tags, schedule, "the job must start the app" | none |
   - If the user typed only the command, reply with one line: "Give me the Git link of the app or service, and mention the folder of your automation project. A Jenkinsfile that already works in your company helps too." Then wait.
   - To change a job that exists in `jenkins/`, nothing is required but the change.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to create the Jenkins job?" options: sonnet, opus, haiku, fable. Wait for the answer.
   - Pass that model in the `model` parameter of every `huong-jenkins-builder` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
3. Launch `huong-jenkins-builder` with the chosen model and this prompt: `PHASE 1` + the input from step 1, one per line, with paths instead of @ mentions. Keep the subagent ID.
4. If the reply starts with `BLOCKED`, show it, or ask its question and launch again with the answer.
5. Show the values and all questions as they are, and ask in one message: "OK with these values? Answer the questions by number." Wait. Without an OK, nothing is written.
   - The company questions come only once. If the user does not know an answer, write a short message with exactly these questions that they can send to the Jenkins administrator, and wait. Never fill in a guess.
   - Never ask for a password or token. If the user pastes one, do not use or repeat it: it belongs in Jenkins, and only its ID here.
6. Resume the same subagent (same model) with `PHASE 2` + the answers. If it cannot be resumed, launch it again with the same model and `PHASE 2`, the input lines, its proposal and the answers. If it returns `OPEN`, ask that and resume again.
7. Show its summary as it is and link the Jenkinsfile and the setup guide. Do not repeat the code in chat. Tell the user once:
   - Nothing was sent to Jenkins and nothing was committed. The guide has the steps to create the job.
   - The files hold company addresses: commit them only to a private repository.
   - If the first run fails, paste the name of the failed stage and its last lines, without passwords.

To change a job later, the user says what should change. The subagent changes the JSON file and the script writes the Jenkinsfile again. A change in the network settings of `company.json` needs that for every job.
