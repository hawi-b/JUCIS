const registrationForm = document.getElementById("registrationForm");
const formStatus = document.getElementById("formStatus");

if (registrationForm && formStatus) {
    registrationForm.addEventListener("submit", function (event) {
        event.preventDefault();

        if (!registrationForm.checkValidity()) {
            formStatus.textContent = "Please complete all required fields correctly.";
            registrationForm.reportValidity();
            return;
        }

        const studentId = document.getElementById("studentId").value.trim();
        const firstName = document.getElementById("firstName").value.trim();
        const lastName = document.getElementById("lastName").value.trim();
        const dateOfBirth = document.getElementById("dateOfBirth").value;

        if (studentId.length < 3) {
            formStatus.textContent = "Please enter a valid Student ID.";
            document.getElementById("studentId").focus();
            return;
        }

        if (!firstName || !lastName) {
            formStatus.textContent = "Please enter both first and last name.";
            return;
        }

        const birthDate = new Date(`${dateOfBirth}T00:00:00`);
        if (birthDate >= new Date()) {
            formStatus.textContent = "Date of birth must be in the past.";
            document.getElementById("dateOfBirth").focus();
            return;
        }

        formStatus.textContent =
            `Form validated successfully! ${firstName} ${lastName} is ready for registration.`;
    });

    registrationForm.addEventListener("reset", function () {
        formStatus.textContent = "";
    });
}
// Check for duplicate Student ID
const students = JSON.parse(
    localStorage.getItem("students") || "[]"
);

const existingStudent = students.find(
    student => student.studentId === studentId
);

if (existingStudent) {
    alert("This Student ID is already registered!");
    return;
}

// Save student for frontend testing
students.push({
    studentId: studentId,
    fullName: fullName
});

localStorage.setItem("students", JSON.stringify(students));

alert("Student registration saved successfully!");