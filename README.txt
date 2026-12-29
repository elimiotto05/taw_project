OVERSEAS MOBILITY - Tecnologie e Applicazioni Web 2025/2026
Group: Elisa Miotto, Amina Harbas, Agnese Ponga

(Work in progress: the Angular frontend is not in this version yet.)


HOW TO RUN IT

You need Docker Desktop, open and running. From this folder:

    docker compose up --build

The first time it takes a few minutes. When the terminal shows
"Server is running on http://localhost:3000", the backend is ready.
You can check it in the browser: http://localhost:3000/api/hello

To stop it press Ctrl+C. To delete also the saved data and start again from
the initial test data:

    docker compose down -v


TEST ACCOUNTS (the password is always Password1!)

    student1@taw.test    student
    student2@taw.test    student
    student3@taw.test    student
    lecturer1@taw.test   referent lecturer
    lecturer2@taw.test   referent lecturer
    staff1@taw.test      Overseas Office


HOW TO RUN THE BACKEND WITHOUT DOCKER (for development)

You need Node.js 22 and PostgreSQL. Create an empty database called
taw_mobility, then:

    cd backend
    copy .env.example .env      (on Mac/Linux: cp .env.example .env)
    npm install
    npm run dev

Write your PostgreSQL password in .env before the last command.
To run the tests: npm test
(they create their own database, taw_mobility_test, and do not change the other one)
